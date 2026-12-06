import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { getPackageDir, parseArgs, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

// Like main.js, resolve explicit resources against the original CLI cwd, not a navigated session.
const startupCwd = process.cwd();
export type Startup = { version: 2; resourceArgs: string[] };
const switches = ["--no-tools", "--no-builtin-tools", "--no-extensions", "--no-mcp", "--no-skills", "--no-prompt-templates", "--no-context-files"];
const pairs = ["--tools", "--exclude-tools", "--extension", "--skill", "--prompt-template"];

export function validateStartup(value: unknown): Startup {
  const input = value as Startup;
  if (!input || typeof input !== "object" || Object.keys(input).sort().join(",") !== "resourceArgs,version" || input.version !== 2 || !Array.isArray(input.resourceArgs)) throw new Error("Invalid subagent startup; expected version 2 resourceArgs only");
  for (let i = 0; i < input.resourceArgs.length; i++) {
    const flag = input.resourceArgs[i];
    if (switches.includes(flag)) continue;
    if (!pairs.includes(flag) || typeof input.resourceArgs[++i] !== "string" || ((!input.resourceArgs[i] && flag !== "--tools" && flag !== "--exclude-tools") || input.resourceArgs[i].startsWith("-"))) throw new Error("Invalid subagent startup resource arguments");
  }
  return { version: 2, resourceArgs: [...input.resourceArgs] };
}

// main strips this core flag before public parseArgs; its effective directory is
// already inherited through PI_CODING_AGENT_DIR. Do not replay or retain its value.
function coreArgs(): string[] {
  const args = process.argv.slice(2);
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--") { rest.push(...args.slice(i)); break; }
    if (args[i] === "--agent-dir") {
      if (!args[++i]) throw new Error("--agent-dir requires a directory");
    } else rest.push(args[i]);
  }
  return rest;
}

export function checkExtensionFlags() {
  // Never inspect/serialize unknown values: a boolean flag can have consumed positional secret text.
  const names = [...parseArgs(coreArgs()).unknownFlags.keys()].filter((name) => name !== "subagent-model");
  if (names.length) throw new Error("Ordinary subagents require provider configuration without extension-specific CLI overrides (except --subagent-model). Relaunch without those overrides; no task submitted.");
}

export async function captureStartup(): Promise<Startup> {
  checkExtensionFlags();
  const parsed = parseArgs(coreArgs());
  let paths: { isLocalPath(value: string): boolean; resolvePath(value: string, cwd: string): string };
  try {
    paths = await import(pathToFileURL(join(getPackageDir(), "dist/utils/paths.js")).href);
    if (typeof paths.isLocalPath !== "function" || typeof paths.resolvePath !== "function") throw new Error("Missing SDK path helpers");
  } catch { throw new Error("Ordinary subagents require the Pi 1.6.0 SDK path helpers (dist/utils/paths.js)"); }
  const resourceArgs: string[] = [];
  for (const [key, flag] of [["tools", "--tools"], ["excludeTools", "--exclude-tools"]] as const) {
    if (parsed[key] !== undefined) resourceArgs.push(flag, parsed[key]!.join(","));
  }
  for (const [key, flag] of [["noTools", "--no-tools"], ["noBuiltinTools", "--no-builtin-tools"], ["noExtensions", "--no-extensions"], ["noMcp", "--no-mcp"], ["noSkills", "--no-skills"], ["noPromptTemplates", "--no-prompt-templates"], ["noContextFiles", "--no-context-files"]] as const) {
    if (parsed[key]) resourceArgs.push(flag);
  }
  for (const [key, flag] of [["extensions", "--extension"], ["skills", "--skill"], ["promptTemplates", "--prompt-template"]] as const) {
    for (const value of parsed[key] ?? []) {
      const resolved = paths.isLocalPath(value) ? paths.resolvePath(value, startupCwd) : value;
      const marker = process.env.HERDR_CHAT_NATIVE_EXTENSION;
      // Exclude only this host's explicitly marked local companion. Same-basename user resources survive.
      if (key === "extensions" && process.env.HERDR_CHAT_HOST === "1" && marker && paths.isLocalPath(value) && paths.isLocalPath(marker)
        && resolved === paths.resolvePath(marker, startupCwd)) continue;
      resourceArgs.push(flag, resolved);
    }
  }
  return validateStartup({ version: 2, resourceArgs });
}

export function managerFlagArgs(pi: ExtensionAPI): string[] {
  const value = pi.getFlag("subagent-model");
  if (value === undefined) return [];
  if (typeof value !== "string") throw new Error("--subagent-model must be a string");
  return ["--subagent-model", value];
}
