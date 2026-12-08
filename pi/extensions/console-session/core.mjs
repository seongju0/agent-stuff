// Pure helpers for console-session; no I/O so they test without a live console.

export const APPS = { staging: { app: "cartwheel-staging", prefix: "stg" }, production: { app: "cartwheel-production", prefix: "prod" } };
export const NAME = /^(stg|prod)-console-\d+$/;
const PROMPT = /(?:staging|PRODUCTION):(\d+)[ ]*([>*"'`\]])\s*$/;
const NOISE = [/8126/, /^[A-Z], \[\d{4}-.* -- datadog:/, /^\s*(INFO|WARN)\b.*(aptible|session|recorded)/i, /session may be recorded/i];

export function nextName(env, taken) {
  const { prefix } = APPS[env];
  for (let n = 1; ; n++) if (!taken.includes(`${prefix}-console-${n}`)) return `${prefix}-console-${n}`;
}

const lastLine = (screen) => screen.split("\n").map((l) => l.trimEnd()).filter(Boolean).at(-1) ?? "";

/** Prompt number if the screen ends at an irb prompt, else undefined. */
export function promptNumber(screen) {
  const m = PROMPT.exec(lastLine(screen));
  return m ? Number(m[1]) : undefined;
}

export const atBash = (screen) => /root@[^:\s]+:[^#\s]*#$/.test(lastLine(screen));

const isPromptLine = (l) => PROMPT.test(l) || /^(?:staging|PRODUCTION):\d+[ ]*[>*"'`\]]/.test(l);

/** Output printed after the prompt numbered `prev`, minus noise, echoed input and the final prompt. */
export function extractOutput(screen, prev) {
  const lines = screen.split("\n").map((l) => l.trimEnd());
  let start = -1;
  lines.forEach((l, i) => { const m = /^(?:staging|PRODUCTION):(\d+)/.exec(l); if (m && Number(m[1]) === prev) start = i; });
  const body = (start >= 0 ? lines.slice(start + 1) : lines.slice(-60)).filter((l) => !isPromptLine(l) && !NOISE.some((r) => r.test(l)));
  return body.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export const filterNoise = (screen) => screen.split("\n").filter((l) => !NOISE.some((r) => r.test(l))).join("\n").trim();

/** Tool-call guard, not a shell sandbox. Explicit unrelated terminal IDs keep
 * other work available; aliases/focus cannot prove a target is unrelated. */
export function bypassesGate(command, ownAddresses = []) {
  const normalized = command.replace(/\\["'\\]/g, " ").replace(/["',\[\]]/g, " ").replace(/\s+/g, " ");
  const consoleName = /\b(?:stg|prod)-console(?:-\d+)?\b/;
  const fullTerminal = /^(?:[a-z0-9_-]+\/)?t[0-9a-z]+$/;
  const protectedTarget = (target, part) => {
    if (ownAddresses.includes(target) || consoleName.test(target ?? "")) return true;
    if (fullTerminal.test(target ?? "")) return false;
    return ownAddresses.length > 0 || consoleName.test(part);
  };
  for (const call of normalized.split(/\bhc\b/).slice(1)) {
    const part = call.split(/[;&|]/, 1)[0];
    const op = /^\s+(?:--json\s+)*(send|keys|put|attach|connect)\b(.*)/.exec(part);
    if (!op) continue;
    if (op[1] === "attach" && /(?:^|\s)--observe(?:\s|$)/.test(op[2])) continue;
    // A raw protocol connection can type through terminal.send/keys/attach.
    if (op[1] === "connect") {
      if (ownAddresses.length || consoleName.test(normalized)) return true;
      continue;
    }
    const args = op[2].replace(/(?:^|\s)--(?:if|timeout|history)(?:=|\s+)\S+/g, " ").replace(/(?:^|\s)--(?:json|force|wait)(?=\s|$)/g, " ").trim().split(/\s+/);
    if (args[0] === "--") args.shift();
    if (protectedTarget(args[0], part)) return true;
  }
  for (const call of normalized.split(/\bherdr-app\b/).slice(1)) {
    const part = call.split(/[;&|]/, 1)[0];
    if (!/\bdo\s+terminal\.(?:send_key|paste|paste_image)\b/.test(part)) continue;
    const target = /(?:--terminal(?:=|\s+)|\bterminal\s*:\s*)(\S+)/.exec(part)?.[1];
    if (protectedTarget(target, part)) return true;
  }
  return false;
}



export function confirmText({ env, name, access, purpose, command }) {
  return [
    env === "production" ? "PRODUCTION console" : "Staging console",
    `Terminal: ${name}`,
    `Model labels this: ${access.toUpperCase()} (not verified; check the code yourself)`,
    `Purpose: ${purpose}`,
    "",
    "Exact text to send:",
    command,
  ].join("\n");
}
