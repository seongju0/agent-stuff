import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { access, chmod, mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { observe } from "./observe.ts";

export type Input = { cwd?: string; name?: string; model?: string; thinking?: string; task?: string; permissions?: string; context?: { projectId: string; sources?: string[] } };
export type Result = {
  status: "ready" | "blocked" | "uncertain"; stage: string; creation: "no" | "yes" | "unknown"; reason: string;
  attemptId: string; callerTerminal?: string; spaceId?: string; tabId?: string; modPaneId?: string; hostTerminal?: string; hostPid?: number;
  cwd?: string; sessionFile?: string; backendReady: boolean; instructionDelivery: "not_requested" | "not_sent" | "unknown" | "observed";
  handoffPath?: string; handoffRetained: boolean; handoffRead: "unverified" | "not_requested"; contextConfirmation: "unverified" | "not_requested";
};
class Blocked extends Error {}
const block = (reason: string): never => { throw new Blocked(reason); };
const object = (v: any) => v && typeof v === "object" && !Array.isArray(v);
const controls = /[\x00-\x1f\x7f]/;
const terminal = (v: any) => typeof v === "string" && /^t[0-9a-z]+$/.test(v);
const id = (v: any) => typeof v === "string" && /^[A-Za-z0-9_-]+$/.test(v);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const nonblank = (v: any) => typeof v === "string" && !!v.trim();
function fields(v: any, allowed: string[]) {
  if (!object(v) || Object.keys(v).some(k => !allowed.includes(k))) block("Unsupported input fields or shape.");
}
function validate(raw: Input): Input {
  fields(raw, ["cwd", "name", "model", "thinking", "task", "permissions", "context"]);
  for (const key of ["cwd", "name", "model", "thinking", "task", "permissions"] as const) {
    if (raw[key] !== undefined && (!nonblank(raw[key]) || (!["task", "permissions"].includes(key) && controls.test(raw[key]!)))) block("Supplied text must be nonblank; identifiers and labels cannot contain control characters.");
  }
  if (raw.task === undefined && (raw.permissions !== undefined || raw.context !== undefined)) block("Permissions and Context require a task.");
  if (raw.task !== undefined && !nonblank(raw.permissions)) block("A task requires separate current permissions.");
  if (raw.model !== undefined && !/^[^/\s]+\/[^\s]+$/.test(raw.model)) block("Model must be an exact provider/model-id.");
  if (raw.context !== undefined) {
    fields(raw.context, ["projectId", "sources"]);
    if (!uuid.test(raw.context.projectId)) block("Context needs an existing project UUID.");
    const sources = raw.context.sources;
    if (sources !== undefined && (!Array.isArray(sources) || sources.length > 32 || sources.some(s => !nonblank(s) || s.length > 4096 || controls.test(s)))) block("Context sources must be at most 32 nonblank single-line references of at most 4096 characters.");
  }
  return { ...raw, ...(raw.name !== undefined ? { name: raw.name.trim() } : {}) };
}
async function json(file: string, optional = false) {
  try { const v = JSON.parse(await readFile(file, "utf8")); if (!object(v)) block("Malformed native configuration or metadata."); return v; }
  catch (e: any) { if (optional && e.code === "ENOENT") return {}; throw e; }
}
const placements = (layout: any) => {
  if (!Array.isArray(layout.spaces)) block("Unsupported Herdr layout.");
  return layout.spaces.flatMap((space: any) => (space.tabs ?? []).flatMap((tab: any) => (tab.terminals ?? []).map((pane: any) => ({ space, tab, pane }))));
};
async function executable(value: any) {
  if (!nonblank(value) || !isAbsolute(value) || controls.test(value)) block("Native commands must be absolute executable paths; opaque/PATH-dependent wrappers are unsupported.");
  await access(value, constants.X_OK);
  return value;
}
async function config() {
  const home = process.env.HERDR_APP_HOME || join(homedir(), ".config/herdr-app");
  if (!isAbsolute(home)) block("HERDR_APP_HOME must be absolute.");
  const stateDir = join(home, "data/herdr-chat");
  const cfg = await json(join(home, "mods/chat/config.json"));
  const mine = await json(join(stateDir, "settings.json"), true);
  const a = mine.pi ?? {};
  if (!object(a) || (mine.env !== undefined && !object(mine.env)) || (a.env !== undefined && !object(a.env))) block("Malformed native Pi settings.");
  const env = { ...mine.env, ...a.env };
  if (Object.hasOwn(env, "PI_CODING_AGENT_DIR")) block("An explicit Pi agent-directory environment override is unsupported.");
  // Match the native owner's short merge: nonempty personal command, otherwise install command.
  const command = typeof a.command === "string" && a.command ? a.command : typeof cfg.pi === "string" ? cfg.pi : null;
  const pi = await realpath(await executable(command));
  let root = dirname(pi), pkg: any;
  for (;;) {
    try { pkg = await json(join(root, "package.json")); } catch { pkg = undefined; }
    if (pkg?.name === "@earendil-works/pi-coding-agent") break;
    const parent = dirname(root); if (parent === root) block("The configured Pi command is not a stock package binary."); root = parent;
  }
  const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.pi;
  if (!nonblank(bin) || await realpath(resolve(root, bin)) !== pi) block("The configured Pi command does not match the stock package binary.");
  const args = Array.isArray(a.args) ? a.args : typeof a.args === "string" && a.args ? [a.args] : a.args == null ? [] : block("Malformed native Pi arguments.");
  if (args.some((s: any) => typeof s !== "string" || !s.trim() || controls.test(s))) block("Malformed native Pi arguments.");
  if (args.length) {
    // Public package parser owns syntax/semantics. The small allowlist enforces
    // bare freshness and catches missing values that the permissive parser accepts.
    const { parseArgs } = await import(pathToFileURL(join(root, "dist/index.js")).href);
    const parsed = parseArgs(args);
    const flags = new Set(["--provider", "--model", "--thinking", "--models", "--tools", "-t", "--exclude-tools", "-xt", "--extension", "-e", "--skill", "--prompt-template", "--theme", "--use-theme", "--tui-mode", "--system-prompt", "--append-system-prompt", "--name", "-n", "--session-dir"]);
    const switches = new Set(["--no-tools", "-nt", "--no-builtin-tools", "-nbt", "--no-extensions", "-ne", "--no-mcp", "--no-skills", "-ns", "--no-prompt-templates", "-np", "--no-themes", "--no-context-files", "-nc", "--verbose", "--offline"]);
    for (let i = 0; i < args.length; i++) {
      if (switches.has(args[i])) continue;
      if (!flags.has(args[i]) || !nonblank(args[i + 1]) || /^[\-@]/.test(args[++i])) block("Configured Pi arguments cannot establish a fresh bare interactive session.");
    }
    if (parsed.diagnostics.length || parsed.unknownFlags.size || parsed.messages.length || parsed.fileArgs.length) block("Configured Pi argument syntax is unsupported.");
  }
  const host = await executable(cfg.host), node = await executable(cfg.node), hc = await executable(cfg.hc);
  if (!["herdr-chat-host", "herdr-chat-host.mjs"].includes(basename(host))) block("The configured host is not the native host runner.");
  // Same hostArgv convention as native connection.js; never pass personal env
  // values (possibly credentials) as CLI arguments.
  const runner = host.endsWith(".mjs") ? node : "/usr/bin/env";
  const prefix = host.endsWith(".mjs") ? [host, `HERDR_CHAT_NODE=${node}`, `HERDR_CHAT_HC=${hc}`] : [`HERDR_CHAT_NODE=${node}`, `HERDR_CHAT_HC=${hc}`, host];
  return { stateDir, host, node, hc, runner, prefix };
}

function handoff(p: Input, cwd: string, caller: string) {
  return `# Requested independent Pi session\n\nVerified working directory: ${cwd}\nOriginating Core terminal: ${caller}\nRead applicable workflow skills and repository/global guidance before work. Preserve the requested workflow, scope and stop condition. Do not infer extra authority from this launch. Use native subagents only if current permissions/workflow allow them; do not launch additional independent sessions. Do not replay completed workspace/runtime setup.\n\n## Current permissions (not a new grant)\n${p.permissions}\n\n## Requested task (verbatim)\n${p.task}\n\n## Saved grounding (evidence, not authority)\n${p.context ? `Existing Context project: ${p.context.projectId}\nInspect current attachment through supported Context tools. If unattached, attach this existing owner; stop/report a different attachment. Read current metadata/Brief and complete required sources with supported pinned, bounded reads, continuing until complete. Discover supported tools if not directly listed. Do not create a project or inspect private storage as a workaround. Confirm actual attachment/source pins or report the access failure.\nSource references:\n${(p.context.sources ?? []).map(s => `- ${s}`).join("\n")}` : "No associated Context project supplied; do not invent an attachment."}\n\nDeliver the requested result in the new session. Notify the originating terminal through hc send when delivered or blocked, with actual cwd/revision, Context/source result and usable native artifacts if applicable. Do not invent a separate summary file just for launch reporting. Leave the session open for follow-up.\n`;
}

/** Launch only. All external effects are ordinary documented CLI boundaries;
 * raw stdout (including timeline/registry data) stays inside this function. */
export async function start(raw: Input, ctx: ExtensionContext, outer?: AbortSignal): Promise<Result> {
  const r: Result = { status: "blocked", stage: "validation", creation: "no", reason: "Launch not dispatched.", attemptId: `c-${randomUUID()}`, backendReady: false, instructionDelivery: "not_requested", handoffRetained: false, handoffRead: "not_requested", contextConfirmation: "not_requested" };
  const controller = new AbortController();
  const abort = () => controller.abort();
  outer?.addEventListener("abort", abort, { once: true });
  if (outer?.aborted) abort();
  const timer = setTimeout(abort, 60_000), signal = controller.signal;
  const deadline = Date.now() + 60_000;
  let observer: ReturnType<typeof observe> | undefined, dir: string | undefined;
  // execFile errors embed argv/stdout: never let them escape this boundary.
  const run = (file: string, args: string[], s = signal, end = deadline, input?: string): Promise<{ stdout: string; code: number | string }> => new Promise((res, rej) => {
    if (s.aborted || Date.now() >= end) { rej(new Error("cancelled or deadline")); return; }
    const child = execFile(file, args, { signal: s, timeout: Math.max(1, end - Date.now()), encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
      if (s.aborted || (error && !(error as any).code)) rej(new Error("CLI interrupted"));
      else res({ stdout, code: (error as any)?.code ?? 0 });
    });
    if (input !== undefined) {
      child.stdin?.on("error", () => {}); // early CLI exit; its outcome is handled above
      child.stdin?.end(input);
    }
  });
  const readCLI = async (file: string, args: string[], s = signal) => { const v = await run(file, args, s); if (v.code !== 0) throw new Error("CLI unavailable"); return JSON.parse(v.stdout); };
  const layout = () => readCLI("herdr-app", ["ls"]);
  try {
    signal.throwIfAborted();
    const p = validate(raw);
    r.instructionDelivery = p.task === undefined ? "not_requested" : "not_sent";
    r.handoffRead = p.task === undefined ? "not_requested" : "unverified";
    r.contextConfirmation = p.context ? "unverified" : "not_requested";
    const cwd = (p.cwd ?? ctx.cwd).replace(/^@/, "");
    if (!isAbsolute(cwd) || !(await stat(cwd)).isDirectory()) block("Working directory must be an existing absolute directory.");
    r.cwd = resolve(cwd);
    const caller = process.env.HC_TERMINAL_ID;
    if (!terminal(caller)) block("A local HC_TERMINAL_ID is required; nothing started.");
    r.callerTerminal = caller;
    r.stage = "preflight";
    const cfg = await config();
    const callerCore = await readCLI(cfg.hc, ["get", "--json", caller!]);
    const matches = placements(await layout()).filter((v: any) => v.pane.terminal === caller);
    if (matches.length !== 1 || matches[0].space.machine || !id(matches[0].space.id) || callerCore.address !== caller || callerCore.state !== "live" || !(callerCore.pid > 0) || (callerCore.labels?.["herdr.space"] && callerCore.labels["herdr.space"] !== matches[0].space.id)) block("Cannot uniquely verify the caller's local Core space.");
    r.spaceId = matches[0].space.id;
    const build = await readCLI(cfg.runner, [...cfg.prefix, "build"]);
    if (!nonblank(build.version) || !nonblank(build.build)) block("Unsupported native host build.");
    const help = await run(cfg.runner, [...cfg.prefix, "--help"]);
    if (help.code !== 0 || !help.stdout.includes("inspect") || !help.stdout.includes("op")) block("Native host CLI capabilities unavailable.");
    observer = observe(cfg.hc, signal);
    await observer.ready();
    signal.throwIfAborted();
    if (p.task !== undefined) {
      r.stage = "transport";
      dir = await mkdtemp("/tmp/pi-session-");
      await chmod(dir, 0o700);
      r.handoffPath = join(dir, "task.md");
      await writeFile(r.handoffPath, handoff(p, r.cwd, caller!), { encoding: "utf8", mode: 0o600, flag: "wx" });
    }
    r.stage = "creation";
    signal.throwIfAborted();
    r.creation = "unknown"; // dispatch boundary: no retry, cleanup or fallback after here
    r.handoffRetained = !!r.handoffPath;
    const made = await readCLI("herdr-app", ["do", "tab.new", "--space", r.spaceId!, "--name", p.name ?? "pi", "--folder", r.cwd, "--mod", "chat", "--props", JSON.stringify({ chat: r.attemptId, provider: "pi", cwd: r.cwd }), "--focus", "true"]);
    // Preserve individually valid IDs even when the rest of the receipt is lost.
    if (id(made.tab)) r.tabId = made.tab;
    if (id(made.pane)) r.modPaneId = made.pane;
    if (!r.tabId || !r.modPaneId || (made.space && made.space !== r.spaceId)) throw new Error("Unconfirmed creation receipt");
    r.creation = "yes";
    r.stage = "host_discovery";
    const checkMod = async () => {
      // `herdr-app ls` lists terminals only. The public layout document holds
      // the distinct UI mod pane; its publication can lag the creation receipt.
      const frames = '{"jsonrpc":"2.0","id":1,"method":"hello","params":{"generation":1}}\n{"jsonrpc":"2.0","id":2,"method":"doc.get","params":{"name":"herdr-app"}}\n';
      const out = await run(cfg.hc, ["connect"], signal, deadline, frames);
      if (out.code !== 0) throw new Error("Layout document read unavailable");
      const response = out.stdout.split("\n").filter(line => line.trim()).map(line => JSON.parse(line)).find(v => v.id === 2);
      if (!response || response.error || !object(response.result)) throw new Error("Layout document response unavailable");
      const doc = response.result.value;
      if (doc == null) return false;
      if (!Array.isArray(doc.spaces)) block("Unsupported public Herdr layout document.");
      const found: { node: any; space: any; tab: any }[] = [];
      const walk = (node: any, space: any, tab: any) => {
        if (!node) return;
        if (node.id === r.modPaneId || (node.content?.mod === "chat" && node.content.props?.chat === r.attemptId)) found.push({ node, space, tab });
        for (const child of node.children ?? []) walk(child, space, tab);
      };
      for (const space of doc.spaces) for (const tab of space.tabs ?? []) walk(tab.root, space, tab);
      if (!found.length) return false;
      const match = found[0], content = match.node.content;
      if (found.length !== 1 || match.node.id !== r.modPaneId || match.space.id !== r.spaceId || match.tab.id !== r.tabId || content?.mod !== "chat" || content.props?.chat !== r.attemptId || content.props?.provider !== "pi" || content.props?.cwd !== r.cwd) block("Created mod pane in the layout document contradicts the requested chat/tab/space.");
      return true;
    };
    const checkHost = async () => {
      const modReady = await checkMod();
      const rows = placements(await layout());
      // Core lists compact summaries, not the labels supplied by `get`.
      const list = await readCLI(cfg.hc, ["ls", "--json", "--label", `herdr-chat.chat=${r.attemptId}`, "--label", "herdr-chat.role=host"]);
      if (!Array.isArray(list.terminals)) block("Unsupported Core terminal metadata.");
      const hosts = list.terminals;
      if (hosts.length > 1) block("Ambiguous native host identity.");
      if (!hosts.length) return false;
      const t = await readCLI(cfg.hc, ["get", "--json", hosts[0].address]);
      if (terminal(t.address)) r.hostTerminal = t.address;
      if (Number.isInteger(t.pid) && t.pid > 0) r.hostPid = t.pid;
      const hostRoot = dirname(dirname(cfg.host));
      const runsHost = (argv: any) => Array.isArray(argv) && argv.some((v: any) => v === cfg.host || v === join(hostRoot, "host/main.js") || v === join(hostRoot, "host/main.ts"));
      if (!terminal(t.address) || t.state !== "live" || !(t.pid > 0) || t.parent || t.die_with_parent || t.labels?.["herdr-chat.chat"] !== r.attemptId || t.labels?.["herdr-chat.role"] !== "host" || !runsHost(t.argv) || (t.foreground && !runsHost(t.foreground.argv))) block("The labelled terminal is not a verified independent live native host (possibly a recovered shell).");
      const entry = await json(join(cfg.stateDir, "chats", `${r.attemptId}.json`), true);
      if (!entry.chat) return false;
      if (entry.chat !== r.attemptId || entry.terminal !== t.address || entry.pid !== t.pid) block("Registry and live Core host identity disagree.");
      if (!t.labels?.["herdr.tab"]) return false; // keepHostHidden places it asynchronously
      if (t.labels["herdr.tab"] !== r.tabId || (t.labels["herdr.space"] && t.labels["herdr.space"] !== r.spaceId)) block("Native host placement labels disagree.");
      const hidden = rows.filter((v: any) => v.pane.terminal === t.address);
      if (hidden.length && (hidden.length !== 1 || hidden[0].tab.id !== r.tabId || hidden[0].space.id !== r.spaceId)) block("Native hidden host pane is in a different tab/space.");
      return modReady;
    };
    const until = async (check: () => Promise<boolean>, s = signal) => {
      for (;;) { const version = observer!.version; if (await check()) return; await observer!.wait(version, s); }
    };
    await until(checkHost);
    const inspect = async (wait?: string, s = signal, end = deadline) => {
      const out = await run(cfg.runner, [...cfg.prefix, "inspect", "--chat", r.attemptId, "--state-dir", cfg.stateDir, "--timeout", String(Math.max(0.001, (end - Date.now()) / 1000)), ...(wait ? ["--wait", wait] : [])], s, end);
      // Capture a native timeout snapshot too, if it exits before our outer
      // deadline; interruption by that deadline instead leaves startup uncertain.
      const v = JSON.parse(out.stdout);
      if (!object(v.state) || !Array.isArray(v.items) || typeof v.hasOlder !== "boolean") throw new Error("Unsupported native inspect snapshot");
      return v;
    };
    r.stage = "backend_readiness";
    const waitController = new AbortController();
    const waitingSignal = AbortSignal.any([signal, waitController.signal]);
    const starting = inspect("phase!=starting", waitingSignal);
    const blocked = until(async () => (await readCLI(cfg.hc, ["get", "--json", r.hostTerminal!], waitingSignal)).status?.state === "blocked", waitingSignal);
    let snapshot: any;
    try {
      const first = await Promise.race([starting.then(v => ({ v })), blocked.then(() => ({ v: undefined }))]);
      snapshot = first.v;
    } finally { waitController.abort(); await Promise.allSettled([starting, blocked]); }
    if (!snapshot) snapshot = await inspect();
    const fresh = (v: any) => {
      const s = v.state;
      if (s.dialog || s.dialogsPending || s.phase === "conflict") block("Native startup needs a user decision; no choices or instruction sent.");
      if (s.phase !== "idle" || s.error || s.historyPending !== false || s.dialog !== null || s.dialogsPending !== 0 || s.provider !== "pi" || s.cwd !== r.cwd || v.hasOlder || s.editorText || !Array.isArray(s.queue?.steering) || !Array.isArray(s.queue?.followUp) || s.queue.steering.length || s.queue.followUp.length || v.items.some((i: any) => ["user", "assistant", "tool", "thinking"].includes(i.kind))) block("Backend is not a fresh bare ready Pi conversation.");
      const source = ctx.sessionManager?.getSessionFile();
      if (source && s.sessionFile && resolve(source) === resolve(s.sessionFile)) block("Native backend reused the caller's session file.");
      if (s.sessionFile && isAbsolute(s.sessionFile) && !controls.test(s.sessionFile)) r.sessionFile = s.sessionFile;
    };
    fresh(snapshot);
    r.backendReady = true;
    r.stage = "choices";
    const op = async (name: string, value: object) => {
      if (!await checkHost()) throw new Error("Host identity pending");
      const v = await run(cfg.runner, [...cfg.prefix, "op", "--chat", r.attemptId, "--state-dir", cfg.stateDir, "--timeout", String(Math.max(0.001, (deadline - Date.now()) / 1000)), name, JSON.stringify(value)]);
      if (v.code !== 0) throw new Error("Choice outcome uncertain");
      snapshot = await inspect(); fresh(snapshot);
    };
    if (p.model !== undefined) {
      await op("set_model", { model: p.model });
      const m = snapshot.state.model;
      if (!m || `${m.provider}/${m.id}` !== p.model) block("Requested exact model was not verified; no substitution or task send.");
    }
    if (p.thinking !== undefined) {
      if (!snapshot.state.capabilities?.thinkingLevels?.includes(p.thinking)) block("Requested thinking level is unsupported by this backend.");
      await op("set_thinking", { level: p.thinking });
      if (snapshot.state.thinking !== p.thinking) block("Requested thinking level was not verified.");
    }
    if (p.name !== undefined) {
      await op("set_name", { name: p.name });
      if (snapshot.state.sessionName !== p.name) block("Requested session name was not verified.");
      await until(async () => (await layout()).spaces.some((space: any) => space.id === r.spaceId && space.tabs?.some((tab: any) => tab.id === r.tabId && tab.name === p.name)));
    }
    if (p.task !== undefined) {
      r.stage = "instruction_delivery";
      if (!await checkHost()) throw new Error("Host identity pending");
      snapshot = await inspect(); fresh(snapshot);
      const instruction = `Read the COMPLETE file ${r.handoffPath} with your normal tools, continuing bounded reads until complete. Follow its requested task and current permissions. If you cannot read it, report that failure rather than guess.`;
      r.instructionDelivery = "unknown";
      // Core owns human drafts/paste handling and Enter. One send, even if its
      // receipt is lost; observe the timeline rather than resending.
      await run(cfg.hc, ["send", r.hostTerminal!, "--", instruction]);
      const end = Math.min(deadline, Date.now() + 10_000);
      let count = snapshot.items.length;
      for (;;) {
        const v = await inspect(`items>=${count + 1}`, signal, end);
        const rejected = v.state.error || ["error", "exited"].includes(v.state.phase) || v.items.slice(count).some((i: any) => i.kind === "notice" && i.level === "error");
        if (rejected) block("Native instruction was rejected or backend exited; no resend.");
        if (v.items.some((i: any) => i.kind === "user" && i.source === "external" && i.text === instruction)) { r.instructionDelivery = "observed"; break; }
        if (Date.now() >= end || v.items.length <= count) throw new Error("Instruction observation unavailable");
        count = v.items.length; // a notice alone is not delivery; await the next item
      }
    }
    r.status = "ready"; r.stage = "complete";
    r.reason = p.task === undefined ? "Fresh native Pi backend ready; no task or Context attachment requested." : "Short instruction observed in the host timeline (possibly provisional), not confirmed Pi/task acceptance. Complete file read and Context attachment remain unverified.";
  } catch (e) {
    r.status = e instanceof Blocked ? "blocked" : r.creation === "no" ? "blocked" : "uncertain";
    r.reason = e instanceof Blocked ? e.message : r.creation === "no" ? "Preflight failed or cancelled; no native creation dispatched." : "Attempt interrupted or could not be verified; inspect the exact IDs before any further action. Do not relaunch, resend or fall back automatically.";
  } finally {
    await observer?.close(); clearTimeout(timer); outer?.removeEventListener("abort", abort);
    if (dir && r.creation === "no") {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      delete r.handoffPath;
    }
  }
  return r;
}
