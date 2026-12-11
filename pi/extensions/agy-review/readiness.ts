import { AcpPeer, BootstrapBudget, type Update } from "./acp.ts";

export type Grounding = { mode: "none" | "pinned" | "live" | "both"; projectId?: string; sources?: string[] };
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const controls = /[\x00-\x1f\x7f]/;
export const nonblank = (v: unknown): v is string => typeof v === "string" && !!v.trim();
export function fields(v: any, allowed: string[]) {
  if (!v || typeof v !== "object" || Array.isArray(v) || Object.keys(v).some(k => !allowed.includes(k))) throw new Error("Unsupported input fields or shape");
}
export function validateGrounding(raw: Grounding): Grounding {
  fields(raw, ["mode", "projectId", "sources"]);
  if (!["none", "pinned", "live", "both"].includes(raw.mode)) throw new Error("Context mode must be none, pinned, live or both");
  if (["live", "both"].includes(raw.mode) ? !uuid.test(raw.projectId ?? "") : raw.projectId !== undefined) throw new Error("Only live/both require an existing owning project UUID; none/pinned forbid projectId");
  if (raw.mode === "none" && raw.sources !== undefined) throw new Error("Context none forbids sources");
  if (raw.sources !== undefined && (!Array.isArray(raw.sources) || raw.sources.length > 32 || raw.sources.some(s => !nonblank(s) || s.length > 4096 || controls.test(s)))) throw new Error("Context sources need at most 32 nonblank single-line references of at most 4096 characters");
  if (["pinned", "both"].includes(raw.mode) && !raw.sources?.length) throw new Error("Pinned/both require source references and complete relevant material in assignment or accessible specified files");
  return structuredClone(raw);
}

/** Native tool evidence, merged by toolCallId; assistant prose is never readiness. */
export class ReadinessEvidence {
  private calls = new Map<string, any>();
  text = "";
  constructor(private initialization = false) {}
  observe(update: Update) {
    if (update.sessionUpdate === "agent_message_chunk" && update.content?.type === "text") this.text += update.content.text;
    if (["tool_call", "tool_call_update"].includes(update.sessionUpdate)) {
      if (!nonblank(update.toolCallId)) throw new Error("Context bootstrap tool update lacks toolCallId");
      const call = { ...this.calls.get(update.toolCallId), ...update };
      this.calls.set(update.toolCallId, call);
      if (this.initialization) {
        const input = this.input(call);
        // Schema inspection can name a Context tool without invoking it. The
        // native lazy call carries Arguments; direct Context calls name the tool.
        if (/^context_/.test(input?.ToolName ?? "") && Object.hasOwn(input, "Arguments") || /^context_\w+$/.test(call.title ?? "")) throw new Error("Context initialization attempted a Context operation; setup not authorized in this turn");
        if (call.status === "failed") throw new Error("Native Context initialization tool failed; no setup or retry");
      }
    }
  }
  private input(call: any) {
    let input = call.rawInput;
    if (typeof input === "string") { try { input = JSON.parse(input); } catch { return undefined; } }
    return input;
  }
  private output(call: any): any {
    const candidates = [call.rawOutput, ...(call.content ?? []).flatMap((c: any) => c.type === "content" && c.content?.type === "text" ? [c.content.text] : [])];
    for (const candidate of candidates) {
      if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) return candidate;
      if (typeof candidate === "string") { try { const value = JSON.parse(candidate); if (value && typeof value === "object") return value; } catch { /* Opaque attach outputs are allowed; opaque status is not evidence. */ } }
    }
  }
  result(expected: string, readOnlyRecovery = false): { ready: boolean; recovery?: "late_publication" | "uncertain_attach"; diagnostic: string } {
    let confirmed = false, attachStarted = false, attachCompleted = false, successful = false, statusSeen = false;
    let terminal: string | undefined;
    const diagnostics: string[] = [];
    for (const call of this.calls.values()) {
      const input = this.input(call);
      const context = input?.ToolName === "context_session" && nonblank(input.ServerName);
      const diagnostic = JSON.stringify([call.rawOutput, call.content, call.title]);
      if (call.status === "failed") diagnostics.push(diagnostic);
      // An explicit terminal failure on discovery or Context cannot become a retry.
      if (call.status === "failed" && /authenticat|unauthorized|disabled|permission.denied|denied|dependency|invalid.pin|source.pin|schema.error|wrong.project/i.test(diagnostic)) terminal = "Native bootstrap reported an auth/permission/configuration/source prerequisite failure";
      if (!context) continue;
      if (!input.Arguments || typeof input.Arguments !== "object" || Object.hasOwn(input.Arguments, "_session_id")) terminal = "MODEL Context arguments must omit _session_id; native hooks own binding";
      const action = input.Arguments?.action;
      if (!["status", "attach"].includes(action)) terminal = "Bootstrap attempted a Context action outside status/attach";
      if (action === "attach") {
        attachStarted = true; confirmed = false;
        if (input.Arguments.selector !== expected) terminal = "Bootstrap attempted attachment to a different project";
        if (call.status === "completed") attachCompleted = true;
      }
      if (call.status === "failed") terminal = "Native Context call failed; no readiness retry";
      if (call.status !== "completed") continue;
      successful = true;
      if (action !== "status") continue;
      statusSeen = true;
      const output = this.output(call);
      if (!output || !Object.hasOwn(output, "selected")) { terminal = "Required native Context status witness is unavailable/opaque"; continue; }
      const selected = output.selected?.id;
      if (selected != null && selected !== expected) terminal = "Context is attached to a different project; no switch authorized";
      confirmed = selected === expected;
    }
    if (terminal) return { ready: false, diagnostic: terminal };
    if (readOnlyRecovery && attachStarted) return { ready: false, diagnostic: "Uncertain-attach recovery attempted another attach instead of read-only status; no further retry" };
    if (confirmed) return { ready: true, diagnostic: "Completed native lazy Context status confirmed the supplied project; hook binding relies on the verified AGY native route" };
    // Prose only qualifies recovery when native evidence has not established
    // readiness; a negative restatement cannot veto a successful status witness.
    if (/authentication required|unauthorized|permission denied|tool disabled|dependency failure|schema error|wrong project|invalid pin|source.pin/i.test(this.text)) return { ready: false, diagnostic: "Bootstrap reported an auth/permission/configuration/source prerequisite failure" };
    if (attachStarted && (!attachCompleted || !statusSeen || !confirmed)) return { ready: false, recovery: "uncertain_attach", diagnostic: "Attach lacks confirming post-status; read-only status recovery only" };
    // Missing publication is the only prose-qualified recovery, never an acceptance signal.
    if (!successful && /(?:dispatcher|call_mcp_tool|context.*tool|mcp.*tool).*(?:absent|unavailable|not available|missing|initializ)|(?:absent|unavailable|missing).*(?:dispatcher|context.*tool)/i.test([this.text, ...diagnostics].join("\n"))) return { ready: false, recovery: "late_publication", diagnostic: "Context dispatcher not published; cause unresolved" };
    return { ready: false, diagnostic: "Context readiness unavailable; no completed expected native status witness (cause unresolved)" };
  }
}

export function initializationPrompt() {
  return "INITIALIZE NATIVE TOOLS ONLY. This read-only primer is a separate turn before Context setup. Inspect only the host-declared lazy dispatcher/schema surface if available. Do not invoke Context operations (including context_session status), attach, read projects/documents, read assignment/source files or begin a substantive review. Do not invent tool names, session identity or a dispatcher. Missing dispatcher on this first turn is permitted: report what is declared or absent, then end the turn. Auth, denial, disabled tools or schema errors: stop and report; do not repair or bypass. This turn is only an initialization boundary, never Context readiness evidence.";
}

export function bootstrapPrompt(project: string, recovery?: "late_publication" | "uncertain_attach") {
  return `PREPARE CONTEXT ONLY. No substantive review or full document reads in this turn. Discover the actual host-provided lazy Context dispatcher/server and read the context_session schema. Never supply _session_id; native hooks own conversation identity. Call actual context_session status. If attached to any project other than ${project}, stop and report the mismatch; never switch. ${recovery === "uncertain_attach" ? "READ-ONLY RECOVERY: only status; do not attach again. Proceed only if status confirms the expected project." : `If unattached, attach this supplied existing owner ${project}, then call status again confirming selected.id. No create/update/save/acknowledge actions.`} Missing/initializing dispatcher: report the observed discovery failure. Auth, denial, disabled tools or schema errors: stop, do not repair or bypass. Tool availability is not action authority. ${recovery === "late_publication" ? "The previous preparatory turn settled; repeat safe discovery/status only, attaching solely if current status is unattached." : ""}`;
}

export async function prepareContext(peer: AcpPeer, grounding: Grounding, budget: BootstrapBudget,
  observe: (evidence?: ReadinessEvidence) => void, checkCurrent: () => void, diagnostics: (text: string) => void) {
  if (!["live", "both"].includes(grounding.mode)) return `${grounding.mode}: no live attachment requested or verified; native MCP readiness not checked`;
  let recovery: "late_publication" | "uncertain_attach" | undefined;
  try {
    checkCurrent(); budget.controller.signal.throwIfAborted();
    const initialization = new ReadinessEvidence(true); observe(initialization);
    let stop: string | undefined;
    try { stop = await peer.prompt(initializationPrompt(), budget.controller.signal); }
    finally { diagnostics(`Initialization (${stop ?? "interrupted"}):\n${initialization.text}`); }
    checkCurrent(); budget.controller.signal.throwIfAborted();
    if (stop !== "end_turn") throw new Error(`Context initialization stopped with ${stop}; no setup or retry`);
    // The primer's end_turn is only a phase boundary. Setup still needs a
    // completed native expected-owner status, with at most one qualified recovery.
    for (let attempt = 0; attempt < 2; attempt++) {
      checkCurrent(); budget.controller.signal.throwIfAborted();
      const evidence = new ReadinessEvidence(); observe(evidence);
      let stop: string | undefined;
      try { stop = await peer.prompt(bootstrapPrompt(grounding.projectId!, recovery), budget.controller.signal); }
      finally { diagnostics(`Bootstrap ${attempt + 1} (${stop ?? "interrupted"}):\n${evidence.text}`); }
      checkCurrent();
      const result = evidence.result(grounding.projectId!, recovery === "uncertain_attach");
      diagnostics(result.diagnostic);
      if (stop !== "end_turn") throw new Error(`Context bootstrap stopped with ${stop}; no retry`);
      if (result.ready) return result.diagnostic;
      if (attempt || !result.recovery || recovery === "uncertain_attach") throw new Error(result.diagnostic);
      recovery = result.recovery;
    }
    throw new Error("Context readiness unavailable");
  } finally { observe(undefined); budget.close(); }
}
