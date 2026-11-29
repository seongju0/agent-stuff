import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { basename, resolve } from "node:path";
import { readFile, stat, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { getAgentDir, SessionManager, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { requireLaunchModel } from "../lib/models.ts";
import { piInvocation } from "../lib/pi-invocation.ts";

export const WORKER_ENTRY = "rex-research-worker";
export type WorkerIdentity = { dir: string; worker: string; sessionId: string };
const execFileAsync = promisify(execFile);

export type SessionResult = {
  backend: "rex";
  terminalId?: string;
  name: string;
  sessionId: string;
  sessionPath: string;
  label: string;
  cwd: string;
  model?: string;
  appendSystemPrompt?: string;
  handoff?: string;
  launchState: "created" | "starting" | "started";
  deliveryState: "not_requested" | "not_submitted" | "unconfirmed" | "accepted";
  workspace?: string;
  workspaceId?: string;
  tabId?: string;
  paneId?: string;
};

type SessionInput = {
  workspace?: string;
  cwd?: string;
  label?: string;
  model?: string;
  handoff?: string;
  appendSystemPrompt?: string;
  research?: { dir: string; worker: string };
};

type RexSession = { session_id: string; label: string };

async function rex<T>(args: string[], signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  // Preserve the caller's selected server; localIdentity rejects remote endpoints
  // before any launch. Never silently switch servers or start a missing service.
  const env = { ...process.env };
  delete env.REX_CLIENT;
  let stdout: string;
  try {
    ({ stdout } = await execFileAsync("rex", ["--autostart=false", ...args], {
      encoding: "utf8", timeout: 10000, maxBuffer: 1024 * 1024, signal, env,
    }));
  } catch (error) {
    // A failed/timed-out CLI can still have printed IDs for a created tab.
    try { Object.assign(error as object, { rexResult: JSON.parse((error as { stdout?: string }).stdout ?? "") }); } catch { /* No parseable effect receipt. */ }
    throw error;
  }
  const result = JSON.parse(stdout);
  if (result?.error) throw Object.assign(new Error(`Rex: ${JSON.stringify(result.error)}`), { rexResult: result });
  return result as T;
}

async function localIdentity(signal?: AbortSignal) {
  const identity = await rex<{ endpoint: string; host_id: string; session_id?: string; block_id?: string }>(["whoami", "--json"], signal);
  if (!identity.endpoint?.startsWith("unix://") || !identity.host_id) throw new Error("Only the local Rex server is supported");
  return identity;
}

/** Exact block identity plus live process IDs; no capture or terminal input. */
export async function getRexBlock(blockId: string, signal?: AbortSignal) {
  if (!/^block:[a-zA-Z0-9-]+$/.test(blockId)) throw new Error("Expected a full Rex block ID");
  const identity = await localIdentity(signal);
  const inspected = await rex<{ session_id: string; block: { block_id: string; host_id: string; window_id: string } }>(["block", "inspect", blockId, "--json"], signal);
  if (inspected.block?.block_id !== blockId || inspected.block.host_id !== identity.host_id ||
      !inspected.session_id || !inspected.block.window_id) throw new Error("Rex returned a different or non-local block");
  const process = await rex<{ last_exit: unknown; child?: { pid: number }; foreground?: { pid: number }; ancestors?: { pid: number }[] }>(["block", "call", "-b", blockId, "process"], signal);
  const pids = [process.child?.pid, process.foreground?.pid, ...(process.ancestors ?? []).map((item) => item.pid)].filter((pid): pid is number => Number.isInteger(pid));
  if (process.last_exit !== null || !pids.length) throw new Error(`Rex block ${blockId} is not a live terminal`);
  return { sessionId: inspected.session_id, windowId: inspected.block.window_id, pids };
}

export async function resolveWorkspace(workspace: string | undefined, research: boolean, signal?: AbortSignal) {
  if (!process.env.REX_BLOCK) throw new Error("This operation requires an interactive Pi session inside Rex");
  const caller = await getRexBlock(process.env.REX_BLOCK, signal);
  const listed = await rex<{ sessions: RexSession[] }>(["ls", "--json"], signal);
  if (!Array.isArray(listed.sessions)) throw new Error("Invalid Rex session listing");
  const requested = workspace ?? caller.sessionId;
  const exact = listed.sessions.filter((session) => session.session_id === requested);
  const matches = exact.length ? exact : listed.sessions.filter((session) => session.label === requested);
  if (matches.length !== 1) throw new Error(`Workspace ${matches.length ? "is ambiguous" : "not found"}: ${requested}`);
  const target = matches[0];
  if (research && target.session_id !== caller.sessionId) throw new Error("Research workers must stay in the caller's Rex session");
  const inspected = await rex<{ session_id: string }>(["session", "inspect", target.session_id, "--json"], signal);
  if (inspected.session_id !== target.session_id) throw new Error("Rex returned a different session");
  return target;
}

export async function resolvePromptFile(path: string | undefined, cwd: string) {
  if (path === undefined) return undefined;
  const file = resolve(cwd, path);
  if (!(await readFile(file, "utf8")).trim()) throw new Error(`Prompt file is empty: ${file}`);
  return file;
}


async function confirmPrompt(result: SessionResult, prompt: string, signal: AbortSignal) {
  while (true) {
    signal.throwIfAborted();
    await getRexBlock(result.terminalId!, signal);
    const entries = (await readFile(result.sessionPath, "utf8")).split("\n").filter(Boolean).flatMap((line) => {
      try { return [JSON.parse(line)]; } catch { return []; }
    });
    const header = entries.find((entry) => entry.type === "session");
    if (header?.id !== result.sessionId) throw new Error("Agent switched sessions before handoff acceptance");
    if (entries.some((entry) => entry.type === "message" && entry.message?.role === "user" &&
      (typeof entry.message.content === "string" ? entry.message.content : entry.message.content?.filter((item: any) => item.type === "text").map((item: any) => item.text).join("\n")) === prompt)) return;
    await delay(250, undefined, { signal });
  }
}


export async function createSession(input: SessionInput, currentCwd: string, ctx: ExtensionContext, signal?: AbortSignal): Promise<SessionResult> {
  signal?.throwIfAborted();
  if (ctx.mode !== "tui" || !process.env.REX_BLOCK) throw new Error("This operation requires an interactive Pi session inside Rex");
  if (input.model) requireLaunchModel(ctx, input.model);
  const appendSystemPrompt = await resolvePromptFile(input.appendSystemPrompt, currentCwd);
  const handoff = await resolvePromptFile(input.handoff, currentCwd);
  const cwd = resolve(currentCwd, input.cwd ?? ".");
  if (!(await stat(cwd)).isDirectory()) throw new Error(`Destination is not a directory: ${cwd}`);
  const target = await resolveWorkspace(input.workspace, !!input.research, signal);
  const label = input.label ?? `Pi ${basename(cwd)}`;
  if (!label.trim() || label.startsWith("-")) throw new Error("Tab label must be non-empty and cannot start with '-'");
  const session = SessionManager.create(cwd, undefined, { id: randomUUID() });
  const sessionPath = session.getSessionFile();
  const header = session.getHeader();
  if (!sessionPath || !header) throw new Error("Pi could not allocate a session file");
  if (input.research) {
    session.appendCustomEntry(WORKER_ENTRY, { ...input.research, sessionId: header.id } satisfies WorkerIdentity);
    // Reserve identity before startup, including when the terminal fails to launch.
    await writeFile(resolve(input.research.dir, `${input.research.worker}.session.json`), JSON.stringify({ session: header.id }), { flag: "wx", mode: 0o600 });
  }
  await writeFile(sessionPath, [header, ...session.getEntries()].map((entry) => JSON.stringify(entry)).join("\n") + "\n", { flag: "wx", mode: 0o600 });
  const prompt = handoff ? `Read and follow the handoff brief at ${JSON.stringify(handoff)}. Treat it as the task instructions; ask if a material ambiguity blocks safe progress.` : undefined;
  const result: SessionResult = {
    backend: "rex", name: `pi-${randomUUID().replaceAll("-", "").slice(0, 24)}`, sessionId: header.id, sessionPath, label, cwd,
    model: input.model, appendSystemPrompt, handoff, launchState: "created", deliveryState: prompt ? "not_submitted" : "not_requested",
    workspace: target.label, workspaceId: target.session_id,
  };
  try {
    const invocation = piInvocation(["--session", sessionPath]);
    const argv = [invocation.command, ...invocation.args];
    if (input.model) argv.push("--model", input.model);
    if (appendSystemPrompt) argv.push("--append-system-prompt", appendSystemPrompt);
    if (prompt) argv.push("--", prompt);
    result.launchState = "starting";
    result.deliveryState = prompt ? "unconfirmed" : "not_requested";
    const created = await rex<{ session_id?: string; window_id?: string; block_ids?: string[] }>([
      "window", "new", "-s", target.session_id, label, "--focus=false", "-c", cwd, "--shell=none", "--json", "--",
      "env", `PI_CODING_AGENT_DIR=${getAgentDir()}`, "PI_HERDR_MANAGED=", "HERDR_RESEARCH_DIR=", "HERDR_RESEARCH_WORKER=",
      `REX_RESEARCH_DIR=${input.research?.dir ?? ""}`, `REX_RESEARCH_WORKER=${input.research?.worker ?? ""}`, ...argv,
    ], signal);
    // Save every known effect ID before validating the response or startup.
    if (typeof created.window_id === "string") result.tabId = created.window_id;
    if (typeof created.block_ids?.[0] === "string") result.terminalId = result.paneId = created.block_ids[0];
    if (!result.tabId || !result.terminalId || (created.session_id && created.session_id !== target.session_id)) throw new Error("Invalid Rex window creation response");
    const live = await getRexBlock(result.terminalId, signal);
    if (live.sessionId !== target.session_id || live.windowId !== result.tabId) throw new Error("Created Rex block is in a different session or tab");
    const startup = AbortSignal.any([AbortSignal.timeout(60000), ...(signal ? [signal] : [])]);
    if (prompt) {
      await confirmPrompt(result, prompt, startup);
      result.deliveryState = "accepted";
    } else {
      while (true) {
        startup.throwIfAborted();
        await getRexBlock(result.terminalId, startup);
        const status = await rex<{ records: { app?: string; state: string }[] }>(["block", "call", "-b", result.terminalId, "program_status"], startup);
        if (status.records?.some((record) => record.app === "pi" && ["idle", "working", "done"].includes(record.state))) break;
        if (status.records?.some((record) => record.app === "pi" && ["blocked", "error"].includes(record.state))) throw new Error("Pi startup is blocked or failed");
        await delay(250, undefined, { signal: startup });
      }
    }
    result.launchState = "started";
    return result;
  } catch (error) {
    const receipt = (error as { rexResult?: { window_id?: string; block_ids?: string[] } }).rexResult;
    if (typeof receipt?.window_id === "string") result.tabId = receipt.window_id;
    if (typeof receipt?.block_ids?.[0] === "string") result.terminalId = result.paneId = receipt.block_ids[0];
    throw Object.assign(new Error(`Pi launch/delivery failed in ${result.terminalId ?? result.name}; launch=${result.launchState}, delivery=${result.deliveryState}: ${error instanceof Error ? error.message : String(error)}. Inspect this existing session/tab; do not blindly relaunch or resend.`), { session: result });
  }
}
