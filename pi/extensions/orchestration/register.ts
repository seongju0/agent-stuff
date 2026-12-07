import { closeSync, fstatSync, openSync, readSync, realpathSync } from "node:fs";
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { OrchestrationStore } from "./store.ts";
import { OrchestrationError, fail, request, parameters, outputSchema, sameActor, bytes, validate, actorSchema, type Actor, type Relationship, type Envelope } from "./contracts.ts";

/** Observe only a bounded native header. A planned path is not a durable session. */
export function actorBinding(ctx: ExtensionContext, mutation = false): Actor | null {
  const manager = ctx.sessionManager;
  if (typeof manager?.getSessionFile !== "function" || typeof manager.getHeader !== "function" || typeof manager.getSessionId !== "function" || typeof manager.buildContextEntries !== "function") fail("unsupported_host", "Native session header and effective-context APIs are required");
  const file = manager.getSessionFile();
  const absent = () => mutation ? fail("session_not_durable", "Send a first conversation message in a saved session before changing relationships") : null;
  if (!file) return absent();
  let fd: number | undefined;
  try {
    const canonical = realpathSync(file);
    fd = openSync(canonical, "r");
    if (!fstatSync(fd).isFile()) fail("store_unavailable", "Native session locator is not a regular file");
    const buffer = Buffer.alloc(65536);
    let end = -1;
    // Stop at the first newline: never load journal bodies, even incidentally into
    // a large read buffer. Native headers are normally only a few hundred bytes.
    for (let index = 0; index < buffer.length; index++) {
      if (readSync(fd, buffer, index, 1, index) !== 1) break;
      if (buffer[index] === 10) { end = index; break; }
    }
    if (end < 0) fail("store_unavailable", "Native session header is unavailable or too large");
    const header = JSON.parse(buffer.subarray(0, end).toString("utf8"));
    const current = manager.getHeader();
    if (header.type !== "session" || header.version !== 3 || header.id !== manager.getSessionId() || current?.type !== "session" || current.version !== 3 || current.id !== header.id) fail("store_unavailable", "Native session headers do not match");
    try { return validate<Actor>(actorSchema, { sessionId: header.id, sessionFile: canonical }); }
    catch { fail("store_unavailable", "Native session binding has unsupported fields"); }
  } catch (error: any) {
    if (error.code === "ENOENT") return absent();
    if (error instanceof OrchestrationError) throw error;
    fail("store_unavailable", "Native session header could not be read");
  } finally { if (fd !== undefined) closeSync(fd); }
}
export function registerOrchestration(pi: ExtensionAPI) {
  let epoch = 0;
  let live = true;
  pi.on("session_start", () => { epoch++; live = true; });
  pi.on("session_shutdown", () => { epoch++; live = false; });
  pi.on("session_before_tree", () => { epoch++; });
  pi.on("session_tree", () => { epoch++; });
  const store = () => new OrchestrationStore(getAgentDir());
  function capture(ctx: ExtensionContext, mutation = false, signal?: AbortSignal) {
    if (!live) fail("stale_session", "Native runtime has shut down");
    if (signal?.aborted) fail("cancelled", "Operation cancelled before effects");
    const capturedEpoch = epoch;
    const actor = actorBinding(ctx, mutation);
    return { actor, check() {
      if (!live || epoch !== capturedEpoch) fail("stale_session", "Session changed while waiting");
      if (signal?.aborted) fail("cancelled", "Operation cancelled before effects");
      if (!sameActor(actor, actorBinding(ctx, mutation))) fail("stale_session", "Native session binding changed while waiting");
    } };
  }
  function skill() {
    if (typeof pi.getCommands !== "function") fail("unsupported_host", "Public skill discovery is required");
    const matches = pi.getCommands().filter(command => command.source === "skill" && command.name === "skill:orchestrate");
    if (matches.length !== 1 || !matches[0].sourceInfo) fail("unsupported_host", "Discover exactly one skill:orchestrate; use the read tool/direct skill if unavailable");
  }
  async function operate(value: unknown, ctx: ExtensionContext, signal?: AbortSignal): Promise<Envelope> {
    const r = request(value);
    const mutation = r.action !== "list" && r.action !== "get";
    const captured = capture(ctx, mutation, signal);
    if (!mutation) return store().read(r, captured.actor);
    let confirmed = false;
    let prompt: string | undefined;
    if (r.action === "create") prompt = `Create relationship “${r.title}”\nContext project: ${r.contextProjectId ?? "none"}\nManager: ${captured.actor!.sessionId}\n${captured.actor!.sessionFile}\nMetadata only; no launch or execution authority.`;
    if (r.action === "transfer" || (r.action === "update_binding" && r.expectedSessionFile)) {
      const current = store().read({ action: "get", relationshipId: r.relationshipId }, captured.actor).result as Relationship;
      const hints = { revision: current.revision, managerSessionId: current.managerSessionId, managerSessionFile: current.managerSessionFile };
      if (current.status === "closed") fail("relationship_closed", "Relationship is permanently closed", hints);
      if (r.action === "transfer") {
        if (captured.actor!.sessionId === current.managerSessionId) fail("invalid_request", "Same-ID changes require update_binding");
        if (current.managerSessionId !== r.expectedFromManagerSessionId || current.managerSessionFile !== r.expectedFromSessionFile) fail("owner_mismatch", "Expected former manager does not match", hints);
        if (r.expectedRevision !== current.revision) fail("revision_conflict", "Relationship changed; read current state", hints);
        prompt = `Transfer “${current.title}” at revision ${r.expectedRevision}\nFrom: ${r.expectedFromManagerSessionId}\n${r.expectedFromSessionFile}\nTo: ${captured.actor!.sessionId}\n${captured.actor!.sessionFile}\nReason: ${r.reason}\nWorker bindings, return addresses and native ownership do not change.`;
      } else {
        if (captured.actor!.sessionId !== current.managerSessionId) fail("not_owner", "Current session is not the manager", hints);
        if (captured.actor!.sessionFile === current.managerSessionFile) fail("invalid_request", "expectedSessionFile is only for relocation");
        if (r.expectedSessionFile !== current.managerSessionFile) fail("locator_mismatch", "Expected former locator does not match", hints);
        if (r.expectedRevision !== current.revision) fail("revision_conflict", "Relationship changed; read current state", hints);
        prompt = `Rebind “${current.title}” at revision ${r.expectedRevision}\nManager: ${captured.actor!.sessionId}\nOld: ${current.managerSessionFile}\nNew: ${captured.actor!.sessionFile}\nThis explicitly adopts the new locator, not a worker or native process.`;
      }
    }
    if (prompt) {
      if (!ctx.hasUI || typeof ctx.ui.confirm !== "function") fail("confirmation_unavailable", "Native human confirmation is required");
      confirmed = await ctx.ui.confirm("Orchestration role change", prompt, signal ? { signal } : undefined);
      captured.check();
      if (!confirmed) fail("cancelled", "Role change cancelled; nothing written");
    }
    captured.check();
    return store().mutate(r, captured.actor!, confirmed);
  }
  pi.registerTool({
    name: "orchestration", label: "Orchestration", parameters, outputSchema, executionMode: "sequential",
    description: "Read or explicitly maintain logical manager/worker/assignment/report references across Pi sessions. list/get are passive paginated reads. Every existing mutation requires relationshipId and expectedRevision. create/transfer/path relocation require native human confirmation. References and read assertions are not authority, execution, report verification or Context reconciliation. No launches, messaging, file-body reads or automatic actions. Read current state before writing; uncertain writes require readback, never automatic replay.",
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, idempotentHint: false },
    async execute(_id, input, signal, _onUpdate, ctx) {
      try {
        const result = await operate(input, ctx, signal);
        return { content: [{ type: "text", text: JSON.stringify(result) }], details: result, structuredContent: result };
      } catch (error) {
        const e = error instanceof OrchestrationError ? error : new OrchestrationError("store_unavailable", "Orchestration operation unavailable");
        const result = { error: { code: e.code, message: e.message.slice(0, 500), ...(e.hints ? { hints: e.hints } : {}) } };
        return { isError: true, content: [{ type: "text", text: `${e.code}: ${e.message}` }], details: result, structuredContent: result };
      }
    },
  });
  pi.registerCommand("orchestrate", {
    description: "Inspect orchestration metadata or explicitly invoke the orchestrate skill",
    async handler(args, ctx) {
      const commandEpoch = epoch;
      try {
        const captured = capture(ctx);
        if (args.trim()) {
          if (typeof ctx.isIdle !== "function" || typeof pi.sendUserMessage !== "function") fail("unsupported_host", "Public idle/dispatch APIs required");
          if (!ctx.isIdle()) fail("invalid_request", "Session is busy; no turn was queued");
          skill(); captured.check();
          pi.sendUserMessage(`/skill:orchestrate ${args}`, { expandPromptTemplates: true });
          ctx.ui.notify("Requested orchestrate skill turn; asynchronous delivery errors use Pi's extension error channel", "info");
          return;
        }
        if (!ctx.hasUI || ctx.mode !== "tui" || typeof ctx.ui.select !== "function") {
          ctx.ui.notify("Use orchestration list/get for metadata; read the orchestrate skill directly. Prompt preparation requires editor-capable TUI.", "info"); return;
        }
        let afterId: string | undefined;
        while (true) {
          const page = store().read({ action: "list", mineOnly: true, ...(afterId ? { afterId } : {}) }, captured.actor);
          const rows = page.result as ReturnType<typeof import("./contracts.ts").summary>[];
          const labels = rows.map(row => `${row.id} · ${row.title} · ${row.status} · r${row.revision} / g${row.managerGeneration}`);
          const choices = [...labels, ...(page.nextAfterId ? ["Next page"] : []), "Prepare skill prompt"];
          const choice = await ctx.ui.select("Managed relationships (references, not authority)", choices);
          captured.check();
          if (!choice) return;
          if (choice === "Next page") { afterId = page.nextAfterId; continue; }
          if (choice === "Prepare skill prompt") {
            skill();
            if (typeof ctx.ui.getEditorText !== "function" || typeof ctx.ui.setEditorText !== "function") fail("unsupported_host", "Use the read tool/direct skill; this UI has no editor");
            const draft = ctx.ui.getEditorText();
            if (draft.trim()) {
              const overwrite = await ctx.ui.confirm("Replace current draft?", "Preparing /skill:orchestrate replaces your nonempty editor text; sending remains a separate human action.");
              captured.check(); if (!overwrite) return;
              if (ctx.ui.getEditorText() !== draft) fail("stale_session", "Editor changed while confirmation was open; draft preserved");
            }
            captured.check(); ctx.ui.setEditorText("/skill:orchestrate "); return;
          }
          const row = rows[labels.indexOf(choice)];
          if (!row) return;
          const inspected = store().read({ action: "get", relationshipId: row.id }, captured.actor);
          await ctx.ui.select(JSON.stringify(inspected.result), ["Back"]);
          captured.check();
        }
      } catch (error) {
        if (!live || epoch !== commandEpoch) return; // Do not touch an invalidated SDK UI context.
        ctx.ui.notify(error instanceof Error ? error.message : "Orchestration unavailable", "error");
      }
    },
  });
  pi.on("before_agent_start", (_event, ctx) => {
    let actor: Actor | null = null;
    let roles: { relationshipId: string; revision: number; managerGeneration: number; contextProjectId: string | null }[] = [];
    let unavailable = false;
    let count = 0;
    try {
      actor = actorBinding(ctx);
      const result = store().orientation(actor);
      roles = result.relationships.map(r => ({ relationshipId: r.id, revision: r.revision, managerGeneration: r.managerGeneration, contextProjectId: r.contextProjectId }));
      count = result.count;
      const truncated = count > roles.length;
      const previous = ctx.sessionManager.buildContextEntries().findLast(entry => entry.type === "custom_message" && entry.customType === "orchestration-context-v1");
      if (!roles.length && !previous) return;
      const pointer = { actor, relationships: roles, count, truncated, disclaimer: "References, not authority or liveness. Get current orchestration state before acting; use list/get for complete membership." };
      while (bytes(pointer) > 3900 && roles.length) { roles.pop(); pointer.truncated = true; }
      // A legal 4096-char native path can itself exceed the pointer budget: unavailable, not a cached role.
      if (bytes(pointer) > 4096) throw new OrchestrationError("payload_too_large", "Actor locator exceeds pointer budget");
      const content = JSON.stringify(pointer);
      if (previous?.type === "custom_message" && previous.content === content) return;
      return { message: { customType: "orchestration-context-v1", content, display: false } };
    } catch { unavailable = true; }
    if (unavailable) {
      const content = JSON.stringify({ unavailable: true, relationships: [], disclaimer: "Orchestration unavailable. Cached roles are not current authority; get current state before acting." });
      const previous = typeof ctx.sessionManager.buildContextEntries === "function" ? ctx.sessionManager.buildContextEntries().findLast(entry => entry.type === "custom_message" && entry.customType === "orchestration-context-v1") : undefined;
      if (previous?.type === "custom_message" && previous.content === content) return;
      return { message: { customType: "orchestration-context-v1", content, display: false } };
    }
  });
}
