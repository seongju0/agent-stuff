import { createHash, randomUUID } from "node:crypto";
import { open, stat } from "node:fs/promises";
import type { LiveTranscript, TranscriptEvent } from "./transcript.ts";
import { messageKey } from "./transcript.ts";

const MiB = 1024 * 1024;
export class InspectionError extends Error { constructor(public code: string, message: string) { super(message); } }
export const jsonBytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
export type DetailRef = { entryRef: string; toolCallId?: string };
export type NativeRow = {
  key: string; kind: "message" | "tool" | "marker" | "gap"; role?: string; text?: string; thinking?: string; streaming?: boolean;
  tool?: { id: string; name: string; args: string; output?: string; started: boolean; partial: boolean; isError?: boolean; durationMs?: number };
  detail?: { text?: DetailRef; thinking?: DetailRef; toolArgs?: DetailRef; toolOutput?: DetailRef }; truncated?: boolean;
};
type Descriptor = { id: string; parent: string | null; type: string; role?: string; messageKey?: string; tools?: { id: string; name: string }[]; toolId?: string; offset: number; length: number; hash: string; ref: string };
type Preview = { rows: NativeRow[]; messageKey?: string };
type FileIdentity = { dev: bigint; ino: bigint; size: bigint; mtimeNs: bigint; ctimeNs: bigint };
const same = (a: FileIdentity, b: FileIdentity) => a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
export function clip(text: string, maximum: number) {
  const b = Buffer.from(text);
  if (b.length <= maximum) return text;
  let end = maximum;
  while (end && (b[end] & 0xc0) === 0x80) end--;
  return b.subarray(0, end).toString("utf8");
}
function content(value: unknown, field = "text", budget = 16 * 1024): string {
  if (typeof value === "string") return field === "text" ? clip(value, budget) : "";
  if (!Array.isArray(value)) return "";
  let text = "";
  for (const part of value) {
    if (!part || typeof part !== "object") continue;
    if (part.type === field && typeof part[field] === "string") text = clip(text + (text ? "\n" : "") + clip(part[field], budget), budget);
  }
  return text;
}
function contentSize(value: unknown, field = "text") {
  if (typeof value === "string") return field === "text" ? Buffer.byteLength(value) : 0;
  if (!Array.isArray(value)) return 0;
  let bytes = 0, parts = 0;
  for (const part of value) if (part?.type === field && typeof part[field] === "string") { bytes += Buffer.byteLength(part[field]); parts++; }
  return bytes + Math.max(0, parts - 1);
}
const imageCount = (value: unknown) => Array.isArray(value) ? value.filter(part => part?.type === "image").length : 0;
function resultPreview(value: unknown) {
  const images = imageCount(value);
  const suffix = images ? `\n[${images} image(s) omitted]` : "";
  return clip(content(value, "text", 8192), 8192 - Buffer.byteLength(suffix)) + suffix;
}
function argumentsText(value: unknown) { try { return typeof value === "string" ? value : JSON.stringify(value) ?? ""; } catch { return "[Arguments unavailable]"; } }
function messageRows(message: any, ref?: string, streaming = false): NativeRow[] {
  if (!message || typeof message.role !== "string") return [];
  if (message.role === "toolResult") {
    if (typeof message.toolCallId !== "string" || message.toolCallId.length > 1024) return [{ key: "unavailable-tool-result", kind: "gap", text: "Tool identity exceeds inspection limits", truncated: true }];
    return [{ key: `tool:${message.toolCallId}`, kind: "tool", tool: { id: message.toolCallId, name: clip(String(message.toolName ?? "tool"), 1024), args: "", output: resultPreview(message.content), started: true, partial: false, isError: !!message.isError, ...(Number.isFinite(message.durationMs) ? { durationMs: message.durationMs } : {}) }, ...(ref ? { detail: { toolOutput: { entryRef: ref } } } : {}), truncated: imageCount(message.content) > 0 || contentSize(message.content) > 8192 }];
  }
  if (!["user", "assistant"].includes(message.role) || !Number.isFinite(message.timestamp)) return [];
  const blocks = Array.isArray(message.content) ? message.content : [];
  const images = blocks.filter((block: any) => block?.type === "image").length;
  const tools = blocks.filter((block: any) => block?.type === "toolCall").length;
  const omissions = [images ? `${images} image(s) omitted` : "", tools > 49 ? `${tools - 49} tool call(s) omitted` : ""].filter(Boolean).join("; ");
  const suffix = omissions ? `\n[${omissions}]` : "";
  const key = messageKey(message);
  const text = clip(content(message.content), 16 * 1024 - Buffer.byteLength(suffix)) + suffix;
  const thinking = clip(content(message.content, "thinking"), 16 * 1024 - Buffer.byteLength(text));
  const rows: NativeRow[] = [{ key, kind: "message", role: message.role, text, thinking, streaming,
    ...(ref ? { detail: { text: { entryRef: ref }, thinking: { entryRef: ref } } } : {}), truncated: images > 0 || tools > 49 || contentSize(message.content) > Buffer.byteLength(text) - Buffer.byteLength(suffix) || contentSize(message.content, "thinking") > Buffer.byteLength(thinking) }];
  for (const block of Array.isArray(message.content) ? message.content : []) {
    if (rows.length >= 50) break;
    if (block?.type === "toolCall" && typeof block.id === "string" && block.id.length <= 1024 && typeof block.name === "string") {
      const args = argumentsText(block.arguments);
      rows.push({ key: `tool:${block.id}`, kind: "tool", tool: { id: block.id, name: clip(block.name, 1024), args: clip(args, 4096), started: false, partial: false }, ...(ref ? { detail: { toolArgs: { entryRef: ref, toolCallId: block.id } } } : {}), truncated: Buffer.byteLength(args) > 4096 });
    }
  }
  // One original entry can contain thousands of tool calls. Project before retention.
  return rows.slice(0, 50);
}
function mergeRows(base: NativeRow[], extra: NativeRow[]): NativeRow[] {
  const map = new Map(base.map(row => [row.key, row]));
  for (const row of extra) {
    const old = map.get(row.key);
    if (old?.tool && row.tool) map.set(row.key, { ...old, ...row, tool: { ...old.tool, ...row.tool, args: row.tool.args || old.tool.args, started: row.tool.started || old.tool.started }, truncated: !!old.truncated || !!row.truncated, detail: { ...old.detail, ...row.detail } });
    else map.set(row.key, old?.detail ? { ...row, detail: { ...old.detail, ...row.detail } } : row);
  }
  return [...map.values()];
}

/** Native-only projection. Never uses ChildRpc or the TUI full-history loader. */
export class NativeTranscript {
  snapshotId = randomUUID();
  historyPartial = false;
  historyGap: string | undefined;
  private descriptors = new Map<string, Descriptor>();
  private previews = new Map<string, Preview>();
  private pending = new Map<string, NativeRow[]>();
  private chain: Descriptor[] = [];
  private refs = new Map<string, Descriptor>();
  private cursors = new Map<string, { snapshot: string; key: string }>();
  private offsets = new Set<string>();
  private projectedRefs = new Map<string, { key: string; field: string }>();
  private identity?: FileIdentity;
  private file?: string;
  private leaf?: string;
  private disposed = false;
  private temporarilyUnavailable = false;
  private oversizedCount = 0;
  private oversizedRef?: string;
  private oversizedRefs = new Map<string, string>();

  dispose() { this.disposed = true; this.descriptors.clear(); this.previews.clear(); this.pending.clear(); this.refs.clear(); this.cursors.clear(); this.offsets.clear(); this.projectedRefs.clear(); this.oversizedRefs.clear(); this.chain = []; }
  complete(event: Extract<TranscriptEvent, { type: "message_end" }>) {
    const key = messageKey(event.message);
    this.pending.set(key, messageRows(event.message));
    this.trimPending();
  }
  private trimPending() {
    let size = [...this.pending.values()].reduce((n, rows) => n + jsonBytes(rows), 0);
    let previewSize = [...this.previews.values()].reduce((n, preview) => n + jsonBytes(preview), 0);
    while (this.previews.size && size + previewSize > 8 * MiB) {
      const id = this.previews.keys().next().value!;
      previewSize -= jsonBytes(this.previews.get(id)); this.previews.delete(id);
    }
    while (size + previewSize > 8 * MiB || this.pending.size > 10000) {
      const key = this.pending.keys().next().value!;
      size -= jsonBytes(this.pending.get(key)); this.pending.delete(key);
      this.historyPartial = true; this.historyGap = "Pending previews evicted; refresh after persistence";
    }
  }
  async scan(file: string | undefined, sessionId: string, signal: AbortSignal) {
    if (this.disposed) throw new InspectionError("cancelled", "Inspection closed");
    if (!file) { this.partial("Session not persisted; live messages only", true); return; }
    let handle: Awaited<ReturnType<typeof open>> | undefined;
    try {
      handle = await open(file, "r");
      const initial = await handle.stat({ bigint: true });
      if (!initial.isFile() || initial.size > BigInt(Number.MAX_SAFE_INTEGER)) throw new InspectionError("inspection_unavailable", "Unsupported session file");
      const size = Number(initial.size);
      const headerBuffer = Buffer.alloc(Math.min(size, MiB + 1));
      const headRead = await handle.read(headerBuffer, 0, headerBuffer.length, 0);
      const headerEnd = headerBuffer.subarray(0, headRead.bytesRead).indexOf(10);
      if (headerEnd < 0 || headerEnd > MiB) throw new InspectionError("inspection_unavailable", "Session header unavailable");
      let header: any;
      try { header = JSON.parse(headerBuffer.subarray(0, headerEnd).toString("utf8")); } catch { throw new InspectionError("inspection_unavailable", "Invalid session header"); }
      if (header.type !== "session" || header.id !== sessionId || header.version !== 3) throw new InspectionError("inspection_unavailable", "Session identity or format is unsupported");
      const descriptors = new Map<string, Descriptor>();
      const previews = new Map<string, Preview>();
      let descriptorBytes = 0, previewBytes = 0, oversized = 0;
      const tail = size > 64 * MiB;
      let partial = tail;
      let gap: string | undefined = partial ? "Only the bounded file tail was scanned" : undefined;
      const start = partial ? Math.max(headerEnd + 1, size - 4 * MiB) : headerEnd + 1;
      let skip = start > headerEnd + 1;
      let lineStart = start, lineSize = 0, chunks: Buffer[] = [], leaf: string | undefined, trailingGap = false;
      const consume = () => {
        if (skip) { skip = false; return; }
        if (lineSize > MiB) { oversized++; partial = true; gap = `${oversized} oversized record(s) omitted; ancestry is incomplete`; trailingGap = true; return; }
        const line = Buffer.concat(chunks, lineSize);
        let entry: any;
        try { entry = JSON.parse(line.toString("utf8")); } catch { trailingGap = true; partial = true; gap = "Unparseable entry; ancestry is incomplete"; return; }
        if (!entry || typeof entry.id !== "string" || entry.id.length > 256 || !(entry.parentId === null || typeof entry.parentId === "string" && entry.parentId.length <= 256)) { trailingGap = true; partial = true; return; }
        const previous = this.descriptors.get(entry.id);
        const digest = hash(line);
        const message = entry.type === "message" ? entry.message : undefined;
        const role = typeof message?.role === "string" ? clip(message.role, 32) : undefined;
        const tools = Array.isArray(message?.content) ? message.content.filter((b: any) => b?.type === "toolCall" && typeof b.id === "string" && b.id.length <= 1024 && typeof b.name === "string").slice(0, 49).map((b: any) => ({ id: b.id, name: clip(b.name, 1024) })) : [];
        const key = role === "toolResult" && typeof message.toolCallId === "string" && message.toolCallId.length <= 1024 || (role === "user" || role === "assistant") && Number.isFinite(message.timestamp) ? messageKey(message) : undefined;
        const d: Descriptor = { id: entry.id, parent: entry.parentId, type: clip(String(entry.type), 128), ...(role ? { role } : {}), ...(key ? { messageKey: key } : {}),
          ...(tools.length ? { tools } : {}), ...(role === "toolResult" && typeof message.toolCallId === "string" && message.toolCallId.length <= 1024 ? { toolId: message.toolCallId } : {}),
          offset: lineStart, length: lineSize, hash: digest, ref: previous?.hash === digest ? previous.ref : randomUUID() };
        if (descriptors.has(d.id)) { trailingGap = true; partial = true; return; }
        descriptors.set(d.id, d); descriptorBytes += jsonBytes(d);
        let rows = entry.type === "message" ? messageRows(entry.message, d.ref) : entry.type === "compaction" ? [{ key: entry.id, kind: "marker" as const, text: "Context compacted · earlier history retained" }] : [];
        // Preview bodies are evicted independently; descriptors never retain raw entry content.
        const p = { rows, ...(key ? { messageKey: key } : {}) };
        previews.set(d.id, p); previewBytes += jsonBytes(p);
        while (previewBytes > 8 * MiB && previews.size) { const key = previews.keys().next().value!; previewBytes -= jsonBytes(previews.get(key)); previews.delete(key); }
        while (descriptors.size > 10000 || descriptorBytes > 4 * MiB) { const key = descriptors.keys().next().value!; descriptorBytes -= jsonBytes(descriptors.get(key)); descriptors.delete(key); const old = previews.get(key); if (old) { previewBytes -= jsonBytes(old); previews.delete(key); } partial = true; gap = "Descriptor retention limit; earlier ancestry unavailable"; }
        leaf = entry.id; trailingGap = false;
      };
      const buffer = Buffer.alloc(64 * 1024);
      for (let position = start; position < size;) {
        signal.throwIfAborted();
        const cached = !tail && position < headRead.bytesRead;
        const bytesRead = cached ? Math.min(buffer.length, headRead.bytesRead - position) : (await handle.read(buffer, 0, Math.min(buffer.length, size - position), position)).bytesRead;
        const current = cached ? headerBuffer.subarray(position, position + bytesRead) : buffer;
        if (!bytesRead) { trailingGap = true; break; }
        let begin = 0;
        for (let i = 0; i < bytesRead; i++) if (current[i] === 10) {
          const part = current.subarray(begin, i); lineSize += part.length;
          if (lineSize <= MiB && !skip) chunks.push(Buffer.from(part));
          consume(); chunks = []; lineSize = 0; lineStart = position + i + 1; begin = i + 1;
        }
        if (begin < bytesRead) { const part = current.subarray(begin, bytesRead); lineSize += part.length; if (lineSize <= MiB && !skip) chunks.push(Buffer.from(part)); }
        position += bytesRead;
      }
      if (lineSize) { trailingGap = true; gap = "Incomplete trailing entry; live messages only"; }
      const after = await handle.stat({ bigint: true });
      const pathState = await stat(file, { bigint: true });
      signal.throwIfAborted();
      if (this.disposed) return;
      if (!same(initial, after) || !same(after, pathState)) { this.partial("Session changed while scanning; live messages only", true); return; }
      if (trailingGap) { this.partial(gap ?? "Unknown trailing record; current branch cannot be proved", true); return; }
      const chain: Descriptor[] = [];
      const visited = new Set<string>();
      let cursor = leaf;
      while (cursor) {
        const d = descriptors.get(cursor);
        if (!d || visited.has(cursor)) { partial = true; gap = "Missing parent link; only a contiguous recent segment is available"; break; }
        visited.add(cursor); chain.push(d); cursor = d.parent ?? undefined;
      }
      chain.reverse();
      // Keep cursors only when the previous leaf remains a proven, byte-identical ancestor.
      if (this.leaf && (!visited.has(this.leaf) || this.chain.some(old => descriptors.get(old.id)?.hash !== old.hash))) { this.snapshotId = randomUUID(); this.cursors.clear(); this.offsets.clear(); }
      this.file = file; this.identity = after; this.descriptors = descriptors; this.previews = previews; this.chain = chain; this.leaf = leaf;
      this.refs = new Map(chain.map(d => [d.ref, d]));
      this.oversizedCount = oversized;
      this.oversizedRef = oversized ? randomUUID() : undefined;
      if (this.oversizedRef) { this.oversizedRefs.set(this.oversizedRef, this.snapshotId); if (this.oversizedRefs.size > 256) this.oversizedRefs.delete(this.oversizedRefs.keys().next().value!); }
      this.historyPartial = partial; this.historyGap = gap && oversized ? `${gap}; ${oversized} oversized record(s) unavailable for detail` : gap; this.temporarilyUnavailable = false;
      for (const d of chain) if (d.messageKey) this.pending.delete(d.messageKey);
      this.trimPending();
    } catch (error) {
      if (signal.aborted) throw new InspectionError("cancelled", "Inspection closed");
      this.partial(error instanceof InspectionError ? error.message : "Session file unavailable; live messages only", true);
      if (error instanceof InspectionError) throw error;
    } finally { await handle?.close(); }
  }
  private partial(reason: string, temporary = false) {
    this.historyPartial = true; this.historyGap = reason;
    if (temporary && this.leaf) { this.temporarilyUnavailable = true; return; }
    this.temporarilyUnavailable = false; this.chain = []; this.refs.clear(); this.leaf = undefined;
    this.previews.clear(); this.descriptors.clear(); this.cursors.clear(); this.offsets.clear(); this.oversizedCount = 0; this.oversizedRef = undefined; this.snapshotId = randomUUID();
  }
  private evicted(d: Descriptor): NativeRow[] {
    if (d.type === "compaction") return [{ key: d.id, kind: "marker", text: "Context compacted · earlier history retained" }];
    const rows: NativeRow[] = [];
    if ((d.role === "user" || d.role === "assistant") && d.messageKey) rows.push({ key: d.messageKey, kind: "gap", text: "Preview evicted; open detail", detail: { text: { entryRef: d.ref }, thinking: { entryRef: d.ref } }, truncated: true });
    for (const tool of d.tools ?? []) rows.push({ key: `tool:${tool.id}`, kind: "tool", tool: { ...tool, args: "[Preview evicted]", started: false, partial: false }, detail: { toolArgs: { entryRef: d.ref, toolCallId: tool.id } }, truncated: true });
    if (d.toolId) rows.push({ key: `tool:${d.toolId}`, kind: "tool", tool: { id: d.toolId, name: "tool", args: "", output: "[Preview evicted]", started: true, partial: false }, detail: { toolOutput: { entryRef: d.ref } }, truncated: true });
    return rows;
  }
  private rows(live?: LiveTranscript) {
    const history = new Map<string, NativeRow>();
    for (const d of this.temporarilyUnavailable ? [] : this.chain) for (const row of this.previews.get(d.id)?.rows ?? this.evicted(d)) {
      const previous = history.get(row.key);
      history.set(row.key, previous ? mergeRows([previous], [row])[0] : row);
    }
    let rows: NativeRow[] = [...history.values()];
    if (!this.temporarilyUnavailable && this.oversizedRef) rows.unshift({ key: `oversized:${this.oversizedRef}`, kind: "gap", text: `${this.oversizedCount} oversized record(s) omitted; original details unavailable`, detail: { text: { entryRef: this.oversizedRef } }, truncated: true });
    for (const extra of this.pending.values()) rows = mergeRows(rows, extra);
    if (live?.assistant) rows = mergeRows(rows, messageRows(live.assistant, undefined, live.streaming));
    for (const tool of live?.tools.values() ?? []) {
      const args = argumentsText(tool.args);
      rows = mergeRows(rows, [{ key: `tool:${tool.id}`, kind: "tool", tool: { id: tool.id, name: clip(tool.name, 1024), args: clip(args, 4096), started: tool.started, partial: !!tool.partial,
        ...(tool.result ? { output: resultPreview(tool.result.content), isError: !!tool.result.isError, ...(tool.result.durationMs !== undefined ? { durationMs: tool.result.durationMs } : {}) } : {}) },
        truncated: Buffer.byteLength(args) > 4096 || !!tool.result && (imageCount(tool.result.content) > 0 || contentSize(tool.result.content) > 8192) }]);
    }
    // Projected pending/live merges happen before the independent final retention limit.
    let bytes = 0;
    for (let index = rows.length - 1; index >= 0; index--) {
      const row = rows[index], size = jsonBytes(row);
      if (bytes + size <= 8 * MiB) { bytes += size; continue; }
      // Keep the descriptor/detail affordance and cursor anchor when a body is evicted.
      rows[index] = { key: row.key, kind: "gap", text: row.detail ? "Preview evicted; open detail" : "Live preview unavailable at retention limit; refresh after persistence", ...(row.detail ? { detail: row.detail } : {}), truncated: true };
      this.historyPartial = true; this.historyGap ??= "Projected preview retention limit";
    }
    return rows;
  }
  page(before: unknown, limit: number, sequence: number, live?: LiveTranscript) {
    const rows = this.rows(live);
    let end = rows.length;
    if (before !== undefined) {
      if (this.temporarilyUnavailable) throw new InspectionError("inspection_unavailable", "Session changing; refresh before using older cursors");
      const cursor = typeof before === "string" ? this.cursors.get(before) : undefined;
      if (!cursor || cursor.snapshot !== this.snapshotId) throw new InspectionError("cursor_reset", "Transcript cursor expired");
      end = rows.findIndex(row => row.key === cursor.key);
      if (end < 0) throw new InspectionError("cursor_reset", "Transcript anchor no longer retained");
    }
    const items: NativeRow[] = [];
    let start = end;
    while (start > 0 && items.length < limit) {
      const original = rows[start - 1];
      const row: NativeRow = structuredClone(jsonBytes(original) > 256 * 1024 - 2048 ? { key: original.key.length <= 2048 ? original.key : `unavailable:${start - 1}`, kind: "gap" as const, text: "Entry preview exceeds inspection limits", truncated: true } : original);
      // Pending/live detail refers only to retained projections, never an unbounded live body.
      for (const field of row.kind === "message" ? ["text", "thinking"] : row.kind === "tool" ? ["toolArgs", "toolOutput"] : []) {
        if (row.detail?.[field as keyof NonNullable<NativeRow["detail"]>]) continue;
        let ref = [...this.projectedRefs].find(([, value]) => value.key === row.key && value.field === field)?.[0];
        if (!ref) { ref = randomUUID(); this.projectedRefs.set(ref, { key: row.key, field }); }
        row.detail = { ...row.detail, [field]: { entryRef: ref, ...(field === "toolArgs" ? { toolCallId: row.tool!.id } : {}) } };
      }
      if (jsonBytes({ items: [row, ...items] }) > 256 * 1024 - 2048) break;
      start--;
      items.unshift(row);
    }
    let nextCursor: string | null = null;
    if (start > 0) { nextCursor = randomUUID(); this.cursors.set(nextCursor, { snapshot: this.snapshotId, key: rows[start].key }); if (this.cursors.size > 256) this.cursors.delete(this.cursors.keys().next().value!); }
    while (this.projectedRefs.size > 256) this.projectedRefs.delete(this.projectedRefs.keys().next().value!);
    return { snapshotId: this.snapshotId, items, nextCursor, liveSequence: sequence, historyPartial: this.historyPartial, ...(this.historyGap ? { historyGap: this.historyGap } : {}), hasMore: start > 0 };
  }
  async detail(snapshotId: string, entryRef: string, field: string, offset: number, toolCallId: string | undefined, sessionId: string, signal: AbortSignal, live?: LiveTranscript) {
    if (this.temporarilyUnavailable) throw new InspectionError("inspection_unavailable", "Session changing; refresh detail later");
    if (snapshotId !== this.snapshotId) throw new InspectionError("cursor_reset", "Transcript snapshot expired");
    if (this.oversizedRefs.get(entryRef) === this.snapshotId) throw new InspectionError("entry_too_large_for_detail", "Original entry exceeds 1 MiB and was never parsed");
    const offsetKey = `${entryRef}:${field}:${toolCallId ?? ""}:${offset}`;
    if (offset !== 0 && !this.offsets.has(offsetKey)) throw new InspectionError("invalid_request", "Detail offset must be owner issued");
    const d = this.refs.get(entryRef);
    if (!d) {
      const ref = this.projectedRefs.get(entryRef);
      const row = ref && ref.field === field ? this.rows(live).find(row => row.key === ref.key) : undefined;
      if (!row) throw new InspectionError("cursor_reset", "Projected entry no longer retained");
      if (field === "toolArgs" && toolCallId !== row.tool?.id) throw new InspectionError("invalid_request", "Tool call identity required");
      const value = field === "text" ? row.text : field === "thinking" ? row.thinking : field === "toolArgs" ? row.tool?.args : row.tool?.output;
      const result = this.chunk(value ?? "", offset, entryRef, field, toolCallId);
      return { ...result, truncated: result.truncated || !!row.truncated };
    }
    if (!this.file || !this.identity) throw new InspectionError("cursor_reset", "Entry no longer retained");
    if (d.length > MiB) throw new InspectionError("entry_too_large_for_detail", "Original entry exceeds 1 MiB");
    const file = this.file, identity = this.identity;
    const handle = await open(file, "r");
    try {
      const initial = await handle.stat({ bigint: true });
      const header = Buffer.alloc(Math.min(Number(initial.size), MiB + 1));
      const hr = await handle.read(header, 0, header.length, 0);
      const newline = header.subarray(0, hr.bytesRead).indexOf(10);
      if (newline < 0 || newline > MiB) throw new InspectionError("inspection_unavailable", "Header unavailable");
      const h = JSON.parse(header.subarray(0, newline).toString("utf8"));
      if (h.id !== sessionId || h.version !== 3 || h.type !== "session") throw new InspectionError("inspection_unavailable", "Session identity changed; refresh before reading detail");
      const buffer = Buffer.alloc(d.length);
      const read = await handle.read(buffer, 0, d.length, d.offset);
      signal.throwIfAborted();
      const after = await handle.stat({ bigint: true });
      const pathState = await stat(file, { bigint: true });
      if (this.disposed || snapshotId !== this.snapshotId) throw new InspectionError("cursor_reset", "Transcript snapshot expired during detail read");
      if (this.temporarilyUnavailable) throw new InspectionError("inspection_unavailable", "Session changing; refresh detail later");
      if (!same(initial, after) || !same(after, pathState) || initial.dev !== identity.dev || initial.ino !== identity.ino) throw new InspectionError("inspection_unavailable", "Session changing; refresh detail later");
      if (read.bytesRead !== d.length || hash(buffer) !== d.hash) throw new InspectionError("cursor_reset", "Entry changed; refresh transcript");
      const entry = JSON.parse(buffer.toString("utf8"));
      if (entry.id !== d.id || entry.parentId !== d.parent) throw new InspectionError("cursor_reset", "Entry identity changed");
      let value: string;
      if (field === "toolArgs") {
        const block = entry.message?.content?.find((b: any) => b.type === "toolCall" && b.id === toolCallId);
        if (!block || !toolCallId) throw new InspectionError("invalid_request", "Tool call identity required");
        value = argumentsText(block.arguments);
      } else if (field === "toolOutput" && entry.message?.role === "toolResult") value = content(entry.message.content, "text", MiB);
      else if (field === "text" || field === "thinking") value = content(entry.message?.content, field, MiB);
      else throw new InspectionError("invalid_request", "Detail field does not match entry");
      return this.chunk(value, offset, entryRef, field, toolCallId);
    } finally { await handle.close(); }
  }
  private chunk(value: string, offset: number, entryRef: string, field: string, toolCallId?: string) {
      const bufferValue = Buffer.from(value);
      if (offset > bufferValue.length || offset && (bufferValue[offset] & 0xc0) === 0x80) throw new InspectionError("invalid_request", "Invalid UTF-8 detail offset");
      let end = Math.min(bufferValue.length, offset + 128 * 1024);
      while (end < bufferValue.length && (bufferValue[end] & 0xc0) === 0x80) end--;
      // The detail DTO itself, including JSON escaping, fits the 128 KiB detail budget.
      while (end > offset && jsonBytes({ text: bufferValue.subarray(offset, end).toString("utf8"), totalBytes: bufferValue.length, nextOffset: end, truncated: true }) > 128 * 1024) {
        end = offset + Math.floor((end - offset) * 0.8);
        while (end > offset && (bufferValue[end] & 0xc0) === 0x80) end--;
      }
      const nextOffset = end < bufferValue.length ? end : null;
      if (nextOffset !== null) { this.offsets.add(`${entryRef}:${field}:${toolCallId ?? ""}:${nextOffset}`); if (this.offsets.size > 256) this.offsets.delete(this.offsets.values().next().value!); }
      return { text: bufferValue.subarray(offset, end).toString("utf8"), totalBytes: bufferValue.length, nextOffset, truncated: nextOffset !== null };
  }
}
