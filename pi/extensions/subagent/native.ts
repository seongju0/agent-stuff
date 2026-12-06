import { randomUUID } from "node:crypto";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { InspectionError, NativeTranscript, jsonBytes } from "./native-transcript.ts";
import type { LiveTranscript, TranscriptEvent } from "./transcript.ts";

export type NativeChild = { snapshot: { id: string; owner: string; name: string; cwd: string; model: string; state: string; sessionPath?: string; latest?: { startedAt: number; durationMs?: number; outcome: string; delivery: string } }; stopping?: boolean; live?: LiveTranscript };
export type SubagentNativeRequest = { v: 1; id: string; sessionId: string; generation: string; domain: "subagent"; action: string; input: Record<string, unknown> };
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function fail(code: string, message: string): never { throw new InspectionError(code, message); }
const fields = (input: Record<string, unknown>, names: string[]) => { if (Object.keys(input).some(k => !names.includes(k))) fail("invalid_request", "Unexpected inspector input field"); };
const pageLimit = (value: unknown) => { const n = value ?? 50; if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > 50) fail("invalid_request", "limit must be 1–50"); return n as number; };
const stateKey = (child: NativeChild) => `${child.snapshot.state}:${child.snapshot.latest?.startedAt ?? ""}:${child.snapshot.latest?.outcome ?? ""}`;
type Slot = { child: NativeChild; stateKey: string; sessionId: string; generation: string; token: string; sequence: number; projection: NativeTranscript; abort: AbortController; scan?: Promise<void>; needsScan: boolean; timer?: ReturnType<typeof setTimeout>; error?: InspectionError };

/** One inspection-only slot per parent. No child controls or history RPC. */
export function registerNativeSubagents(pi: ExtensionAPI, context: () => ExtensionContext | undefined, children: () => Map<string, NativeChild>) {
  let slot: Slot | undefined;
  let scanInFlight: Promise<void> = Promise.resolve();
  let listRevision = 0;
  const cursors = new Map<string, { identity: string; position: number }>();
  function close() {
    if (!slot) return;
    clearTimeout(slot.timer); slot.abort.abort(); slot.projection.dispose(); slot = undefined;
  }
  function scan(s: Slot) {
    if (s.scan) { s.needsScan = true; return s.scan; }
    s.needsScan = false;
    // A new lease waits for the previous aborted read to release its handle.
    s.scan = scanInFlight.catch(() => {}).then(async () => {
      if (slot !== s || s.abort.signal.aborted) return;
      try { await s.projection.scan(s.child.snapshot.sessionPath, s.child.snapshot.id, s.abort.signal); s.error = undefined; }
      catch (error) { if (!s.abort.signal.aborted) s.error = error instanceof InspectionError ? error : new InspectionError("inspection_unavailable", "Transcript read unavailable"); }
    }).finally(() => { s.scan = undefined; if (slot === s) { notify(s); if (s.needsScan) schedule(s); } });
    scanInFlight = s.scan;
    return s.scan;
  }
  function notify(s: Slot) {
    if (slot !== s || s.abort.signal.aborted) return;
    s.sequence++;
    try { pi.events.emit("pi.subagent.native.changed.v1", { v: 1, sessionId: s.sessionId, domain: "subagent", watchToken: s.token, childId: s.child.snapshot.id, sequence: s.sequence }); } catch {}
  }
  function schedule(s: Slot) {
    if (s.timer) return;
    s.timer = setTimeout(() => { s.timer = undefined; if (slot !== s) return; if (s.needsScan) void scan(s); else notify(s); }, 150);
  }
  function changed(child?: NativeChild, rescan = false) {
    if (!child) listRevision++;
    if (slot && (!child || slot.child === child)) {
      const key = stateKey(slot.child);
      slot.needsScan ||= rescan || key !== slot.stateKey;
      slot.stateKey = key;
      schedule(slot);
    }
  }
  function event(child: NativeChild, event: TranscriptEvent) {
    if (slot?.child !== child) return;
    if (event.type === "message_end") slot.projection.complete(event);
    changed(child, event.type === "message_end");
  }
  function reply(r: SubagentNativeRequest, result?: unknown, error?: unknown) {
    const { input: _input, ...identity } = r;
    const response = error ? { ...identity, kind: "reply", ok: false, error: { code: error instanceof InspectionError ? error.code : "inspection_unavailable", message: error instanceof InspectionError ? error.message.slice(0, 256) : "Native inspection unavailable" } } : { ...identity, kind: "reply", ok: true, result };
    try { pi.events.emit("pi.subagent.native.reply.v1", response); } catch {}
  }
  pi.events.on("pi.subagent.native.request.v1", async (value: unknown) => {
    const r = value as SubagentNativeRequest;
    // Reject uncorrelatable records without reflecting untrusted payloads.
    if (!r || typeof r !== "object" || Object.keys(r).sort().join(",") !== "action,domain,generation,id,input,sessionId,v" || r.v !== 1 || r.domain !== "subagent" || !uuid(r.id) || !uuid(r.generation)
      || typeof r.sessionId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(r.sessionId) || typeof r.action !== "string" || !r.input || typeof r.input !== "object" || Array.isArray(r.input)) return;
    const ctx = context();
    try {
      if (jsonBytes(r) > 128 * 1024) fail("payload_too_large", "Inspector request exceeds 128 KiB");
      if (!ctx || ctx.mode !== "rpc" || process.env.HERDR_CHAT_HOST !== "1" || process.env.PI_SUBAGENT === "1") fail("unavailable", "Native inspection requires the host parent RPC session");
      if (ctx.sessionManager.getSessionId() !== r.sessionId) fail("stale_session", "Parent session changed");
      const input = r.input;
      let result: unknown;
      if (r.action === "describe") { fields(input, []); result = { version: 1, actions: ["describe", "list", "watch", "unwatch", "page", "detail"] }; }
      else if (r.action === "list") {
        fields(input, ["cursor", "limit"]);
        const limit = pageLimit(input.limit);
        const identity = `${r.sessionId}:${r.generation}:${listRevision}`;
        const cursor = typeof input.cursor === "string" ? cursors.get(input.cursor) : undefined;
        if (input.cursor !== undefined && (!cursor || cursor.identity !== identity)) fail("cursor_reset", "Child list changed; reload");
        const all = [...children().values()].map(child => ({ id: child.snapshot.id, name: child.snapshot.name, cwd: child.snapshot.cwd, model: child.snapshot.model,
          processState: child.snapshot.state, stopping: !!child.stopping, runOutcome: child.snapshot.latest?.outcome ?? null, deliveryState: child.snapshot.latest?.delivery ?? null,
          startedAt: child.snapshot.latest?.startedAt ?? null, durationMs: child.snapshot.latest?.durationMs ?? null })).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0) || a.id.localeCompare(b.id));
        const items: typeof all = [];
        let position = cursor?.position ?? 0;
        while (position < all.length && items.length < limit) { if (jsonBytes({ items: [...items, all[position]], total: all.length, nextCursor: "x".repeat(36) }) > 256 * 1024) break; items.push(all[position++]); }
        if (!items.length && position < all.length) fail("payload_too_large", "Child summary exceeds page budget");
        let nextCursor: string | null = null;
        if (position < all.length) { nextCursor = randomUUID(); cursors.set(nextCursor, { identity, position }); if (cursors.size > 256) cursors.delete(cursors.keys().next().value!); }
        result = { items, total: all.length, nextCursor };
      } else if (r.action === "unwatch") {
        fields(input, ["watchToken"]);
        if (!uuid(input.watchToken)) fail("invalid_request", "Invalid watch token");
        if (slot?.token === input.watchToken && slot.sessionId === r.sessionId && slot.generation === r.generation) close();
        result = {};
      } else {
        fields(input, r.action === "watch" ? ["childId", "watchToken"] : r.action === "page" ? ["childId", "watchToken", "before", "limit"] : r.action === "detail" ? ["childId", "watchToken", "snapshotId", "entryRef", "field", "offset", "toolCallId"] : []);
        if (!["watch", "page", "detail"].includes(r.action) || typeof input.childId !== "string" || !uuid(input.watchToken)) fail("invalid_request", "Invalid inspector action or identity");
        const child = children().get(input.childId);
        if (!child || child.snapshot.owner !== r.sessionId) fail("not_found", "Unknown owned child");
        if (r.action === "watch") {
          if (slot && (slot.token !== input.watchToken || slot.child !== child || slot.sessionId !== r.sessionId || slot.generation !== r.generation)) fail("inspector_in_use", "Live inspection is open in another view");
          if (!slot) slot = { child, stateKey: stateKey(child), sessionId: r.sessionId, generation: r.generation, token: input.watchToken, sequence: 0, projection: new NativeTranscript(), abort: new AbortController(), needsScan: false };
          // Reserve synchronously before any scan/file await. Watch acknowledgement does not transfer bodies.
          const s = slot;
          void scan(s);
          result = { childId: child.snapshot.id, watchToken: s.token, sequence: s.sequence };
        } else {
          const s = slot;
          if (!s || s.child !== child || s.token !== input.watchToken || s.sessionId !== r.sessionId || s.generation !== r.generation) fail("cursor_reset", "Inspector lease expired");
          if (s.scan) await s.scan;
          if (slot !== s || context() !== ctx || ctx.sessionManager.getSessionId() !== r.sessionId) fail("stale_session", "Inspector ownership changed");
          if (s.error) throw s.error;
          if (r.action === "page") {
            if (input.before !== undefined && typeof input.before !== "string") fail("invalid_request", "Invalid page cursor");
            result = { childId: child.snapshot.id, ...s.projection.page(input.before, pageLimit(input.limit), s.sequence, child.live) };
          } else {
            if (!uuid(input.snapshotId) || !uuid(input.entryRef) || !["text", "thinking", "toolArgs", "toolOutput"].includes(input.field as string)
              || input.toolCallId !== undefined && (typeof input.toolCallId !== "string" || input.toolCallId.length > 1024)
              || input.offset !== undefined && (!Number.isSafeInteger(input.offset) || (input.offset as number) < 0)) fail("invalid_request", "Invalid detail reference");
            result = await s.projection.detail(input.snapshotId, input.entryRef, input.field as string, (input.offset ?? 0) as number, input.toolCallId as string | undefined, child.snapshot.id, s.abort.signal, child.live);
            if (slot !== s || context() !== ctx) fail("stale_session", "Inspector ownership changed");
          }
        }
      }
      if (jsonBytes(result) > 256 * 1024) fail("payload_too_large", "Inspector response exceeds page budget");
      reply(r, result);
    } catch (error) { reply(r, undefined, error); }
  });
  return { close, changed, event };
}
