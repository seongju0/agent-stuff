import { execFile } from "node:child_process";
import { appendFileSync } from "node:fs";
import { promisify } from "node:util";
import { Type } from "@earendil-works/pi-ai";
import { defineTool, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";

import { APPS, NAME, atBash, bypassesGate, confirmText, extractOutput, filterNoise, nextName, promptNumber } from "./core.mjs";
import { looksMutating, withFlags } from "./guards.mjs";
import { observeUntil } from "./observe.mjs";

const run = promisify(execFile);
// Never restart services, select another session, or fall back to another backend.
const cli = async (file: string, args: string[], signal?: AbortSignal) => (await run(file, args, { encoding: "utf8", timeout: 90000, signal, maxBuffer: 4 * 1024 * 1024 })).stdout;
const hc = (args: string[], signal?: AbortSignal) => cli("hc", args, signal);
const layout = async (signal?: AbortSignal) => JSON.parse(await cli("herdr-app", ["ls"], signal));
const terminalId = (value: unknown): value is string => typeof value === "string" && /^t[0-9a-z]+$/.test(value);
const placements = (data: any) => {
  if (!Array.isArray(data.spaces)) throw new Error("Unexpected Herdr layout; refusing to guess a destination.");
  return data.spaces.flatMap((space: any) => (space.tabs ?? []).flatMap((tab: any) => (tab.terminals ?? []).map((pane: any) => ({ space, tab, pane }))));
};
const text = (t: string, details?: unknown) => ({ content: [{ type: "text" as const, text: t }], details });
const MAX_OUTPUT = 20000;
type Console = { name: string; terminalId: string; parentId: string; spaceId: string; tabId?: string; paneId?: string };
const recovery = (t: Console) => `${t.name}: terminal ${t.terminalId}, pane ${t.paneId ?? "unconfirmed"}, tab ${t.tabId ?? "unconfirmed"}, space ${t.spaceId}, parent ${t.parentId}`;
const read = async (t: Console, lines = 200, signal?: AbortSignal) => (await hc(["read", "--lines", String(lines), t.terminalId], signal)).split("\n").slice(-lines).join("\n");

async function until(t: Console, ok: (screen: string) => boolean, seconds: number, signal?: AbortSignal) {
  const result = await observeUntil({ args: ["attach", "--observe", t.terminalId], snapshot: () => read(t, 200, signal), accept: ok, seconds, signal });
  return { screen: result.value, done: result.done };
}

export default function (pi: ExtensionAPI) {
  // Only terminals created by this extension instance are owned. Never adopt old
  // Herdr state or arbitrary similarly named tabs (including after a reload).
  const started = new Map<string, Console>();
  const phi = (ctx: ExtensionContext) => {
    if (ctx.model?.provider !== "anthropic") throw new Error("Console output can contain PHI; switch to an Anthropic model with /model.");
  };
  const inspect = async (t: Console, signal?: AbortSignal) => {
    const info = JSON.parse(await hc(["get", t.terminalId], signal));
    if (info.address !== t.terminalId || info.parent !== t.parentId || info.labels?.["herdr.space"] !== t.spaceId) throw new Error(`Console target changed; refusing to act on ${recovery(t)}.`);
    return info;
  };
  const target = async (name: string, signal?: AbortSignal) => {
    const t = started.get(name);
    if (!NAME.test(name) || !t) throw new Error(`Console ${name} is not owned by this extension instance. Existing/legacy terminals are never adopted.`);
    const state = await inspect(t, signal);
    if (state.state !== "live" || !(state.pid > 0)) throw new Error(`Console process is not running: ${recovery(t)}.`);
    if (t.tabId) {
      if (state.keep) throw new Error(`Console recovery was enabled; refusing further input: ${recovery(t)}.`);
      const rows = placements(await layout(signal)).filter((p: any) => p.pane.terminal === t.terminalId);
      if (rows.length !== 1 || rows[0].space.id !== t.spaceId || rows[0].tab.id !== t.tabId || rows[0].pane.pane !== t.paneId) throw new Error(`Console placement changed; refusing further input: ${recovery(t)}.`);
    }
    return t;
  };
  const guarded = async (t: Console, action: () => Promise<any>) => {
    try { return await action(); }
    catch (e: any) {
      // Say why it failed without echoing command text (execFile errors embed the full command line).
      const why = e?.cmd ? `a Herdr call failed (code ${e.code ?? "none"}, signal ${e.signal ?? "none"})` : `${e?.name ?? "Error"}: ${String(e?.message ?? e).split("\n")[0].slice(0, 160)}`;
      try { appendFileSync("/tmp/console-session-last-error.log", `${new Date().toISOString()} ${recovery(t)} ${why}\n${e?.cmd ? "" : String(e?.stack ?? "").slice(0, 1500)}\n`); } catch { /* diagnostics only */ }
      return { ...text(`Operation failed or was interrupted; effects may be partial. Do not replay automatically. Inspect console_read / console_status first. Reason: ${why}. Recovery: ${recovery(t)}.`, t), isError: true };
    }
  };
  // Core owns draft handling and Enter. Never split, force, or retry delivery.
  const send = (t: Console, command: string, signal?: AbortSignal) => hc(["send", t.terminalId, "--", command], signal);
  const close = async (t: Console, signal?: AbortSignal) => {
    const state = await inspect(t, signal);
    if (state.state === "live") await hc(["kill", t.terminalId], signal);
    await hc(["rm", t.terminalId], signal);
    started.delete(t.name);
  };

  pi.registerTool(defineTool({
    name: "console_start", label: "Start Rails console", executionMode: "sequential",
    description: "Start a numbered visible Herdr tab (stg-console-N or prod-console-N), boot Aptible to Rails, and return exact recovery IDs. Every later command needs console_send approval. Never replay a failed start automatically.",
    parameters: Type.Object({ env: Type.Union([Type.Literal("staging"), Type.Literal("production")]) }),
    async execute(_id, params, signal, _u, ctx) {
      phi(ctx);
      const parentId = process.env.HC_TERMINAL_ID;
      if (!terminalId(parentId)) throw new Error("Cannot resolve this Pi terminal's HC_TERMINAL_ID; nothing started. Open Pi in the intended Herdr terminal.");
      const current = await layout(signal);
      const matches = placements(current).filter((p: any) => p.pane.terminal === parentId);
      if (matches.length !== 1 || matches[0].space.machine) throw new Error("Cannot uniquely resolve this Pi terminal's local Herdr space; nothing started.");
      const spaceId = matches[0].space.id;
      const terminals = JSON.parse(await hc(["ls"], signal)).terminals;
      if (!Array.isArray(terminals)) throw new Error("Unexpected Herdr terminal listing; nothing started.");
      const name = nextName(params.env, [...current.spaces.flatMap((s: any) => s.tabs.map((w: any) => w.name)), ...terminals.map((t: any) => t.name), ...started.keys()]);
      let info;
      try {
        info = JSON.parse(await hc(["run", "--bg", "--parent", parentId, "--name", name, "--label", `herdr.space=${spaceId}`, "--no-notify", "--", "aptible", "ssh", "--app", APPS[params.env].app], signal));
      } catch {
        return { ...text(`Start failed or was interrupted; a terminal/tab may already exist. Do NOT retry automatically. Inspect Herdr terminal ${name} in space ${spaceId} (parent ${parentId}) before any further action. No terminal was adopted.`, { name, spaceId, parentId }), isError: true };
      }
      if (!terminalId(info.address) || info.parent !== parentId) return { ...text(`Unexpected Herdr creation result. Do NOT retry; inspect terminal ${name} in space ${spaceId}.`, { name, spaceId, parentId, terminalId: info.address }), isError: true };
      const t: Console = { name, terminalId: info.address, parentId, spaceId };
      started.set(name, t);
      return guarded(t, async () => {
        await target(name, signal);
        const placement = await observeUntil({ args: ["events", "--terminal", t.terminalId], seconds: 15, signal,
          snapshot: async () => placements(await layout(signal)).filter((p: any) => p.pane.terminal === t.terminalId),
          accept: (rows: any[]) => rows.length === 1 && rows[0].space.id === spaceId && typeof rows[0].tab.id === "string" && typeof rows[0].pane.pane === "string",
        });
        if (!placement.done) throw new Error("Console tab placement not confirmed within 15s; do not replay the launch.");
        t.tabId = placement.value[0].tab.id;
        t.paneId = placement.value[0].pane.pane;
        // The app adopts space-labelled terminals with keep enabled and a numeric
        // tab name. Name this exact new tab, then disable shell recovery before input.
        await cli("herdr-app", ["do", "tab.rename", "--id", t.tabId!, "--name", name], signal);
        await hc(["keep", t.terminalId, "--off"], signal);
        const verified = placements(await layout(signal)).find((p: any) => p.pane.terminal === t.terminalId);
        if (verified?.tab.name !== name) throw new Error("Console tab name was not confirmed; do not replay.");
        await target(name, signal);
        const bash = await until(t, atBash, 90, signal);
        if (!bash.done) return { ...text(`No bash prompt after 90s; do not replay. Recovery: ${recovery(t)}.\n${filterNoise(bash.screen).slice(-MAX_OUTPUT)}`, t), isError: true };
        await target(name, signal);
        phi(ctx);
        await send(t, "bin/rails console", signal);
        const irb = await until(t, (s) => promptNumber(s) !== undefined, 120, signal);
        if (!irb.done) return { ...text(`Rails prompt did not appear after 120s; do not replay. Recovery: ${recovery(t)}.\n${filterNoise(irb.screen).slice(-MAX_OUTPUT)}`, t), isError: true };
        await target(name, signal);
        return text(`${name} ready at the ${params.env} Rails console. Watch the named Herdr tab. Close with console_close. Recovery: ${recovery(t)}.`, t);
      });
    },
  }));

  pi.registerTool(defineTool({
    name: "console_send", label: "Send to Rails console", executionMode: "sequential",
    description: "Send one command/script. access=\"read\" sends without a prompt unless the text looks like it could change data or call outside services; access=\"write\" (or a flagged read) needs approval of the exact text. One send, never a replay. Label access honestly; state purpose, records touched and expected output.",
    parameters: Type.Object({ name: Type.String(), command: Type.String(), purpose: Type.String(), access: Type.Union([Type.Literal("read"), Type.Literal("write")]), timeoutSeconds: Type.Optional(Type.Number({ minimum: 0, maximum: 600 })) }),
    async execute(_id, params, signal, _u, ctx) {
      phi(ctx);
      const { name, command, purpose, access } = params;
      if (!command.trim() || /[\x00-\x09\x0b-\x1f\x7f]/.test(command)) throw new Error("Command must be nonempty Ruby text without terminal control characters (newlines are allowed). Nothing sent.");
      const t = await target(name, signal);
      const env = name.startsWith("prod") ? "production" : "staging";
      // Reads go through without a prompt; writes, and reads that look like they could change data, need exact-text approval.
      const flags = access === "read" ? looksMutating(command) : [];
      if (access === "write" || flags.length) {
        if (!ctx.hasUI) throw new Error("Approval needs an interactive UI; nothing was sent.");
        if (!await ctx.ui.confirm(`Send to ${name}?`, withFlags(confirmText({ env, name, access, purpose, command }), flags))) return { ...text("User declined. Nothing was sent."), isError: true };
      } else if (ctx.hasUI) ctx.ui.notify?.(`Read-only send to ${name} (no approval needed): ${purpose}`, "info");
      phi(ctx);
      await target(name, signal);
      const before = promptNumber(await read(t, 50, signal));
      if (before === undefined) throw new Error(`Console is busy or exited. Use console_read; nothing sent. Recovery: ${recovery(t)}.`);
      return guarded(t, async () => {
        await send(t, command, signal);
        const after = await until(t, (s) => { const n = promptNumber(s); return n !== undefined && n > before; }, params.timeoutSeconds ?? 60, signal);
        if (after.done) await target(name, signal);
        return text(`${after.done ? "Finished" : "NOT finished (timed out; may still be running; do not resend; check console_read)"}. Recovery: ${recovery(t)}.\n${extractOutput(after.screen, before).slice(-MAX_OUTPUT)}`, { ...t, done: after.done });
      });
    },
  }));

  pi.registerTool(defineTool({
    name: "console_read", label: "Read Rails console", executionMode: "sequential",
    description: "Read recent output of an owned Herdr console, noise filtered. No approval.",
    parameters: Type.Object({ name: Type.String(), lines: Type.Optional(Type.Integer({ minimum: 1, maximum: 2000 })) }),
    async execute(_id, params, signal, _u, ctx) {
      phi(ctx);
      const t = await target(params.name, signal);
      return guarded(t, async () => text(filterNoise(await read(t, params.lines ?? 100, signal)).slice(-MAX_OUTPUT), t));
    },
  }));
  pi.registerTool(defineTool({
    name: "console_status", label: "Rails console status", executionMode: "sequential",
    description: "List only this extension instance's Herdr consoles and process state, without capturing console output.",
    parameters: Type.Object({}),
    async execute(_id, _p, signal, _u, ctx) {
      phi(ctx);
      const rows = [];
      for (const t of started.values()) {
        try { const state = await inspect(t, signal); rows.push(`${recovery(t)}: ${state.state === "live" && state.pid > 0 ? "process running (use console_read to check prompt)" : "process exited"}`); }
        catch { rows.push(`${recovery(t)}: unavailable (not retargeted)`); }
      }
      return text(rows.join("\n") || "No Herdr consoles owned by this extension instance.");
    },
  }));
  pi.registerTool(defineTool({
    name: "console_close", label: "Close Rails console", executionMode: "sequential",
    description: "End and remove an owned console terminal, never its containing space/tab. Use when the user asks to close it.",
    parameters: Type.Object({ name: Type.String() }),
    async execute(_id, params, signal) {
      const t = started.get(params.name);
      if (!t) throw new Error("Console is not owned by this extension instance.");
      return guarded(t, async () => {
        await close(t, signal);
        return text(`${params.name} closed.`, t);
      });
    },
  }));

  // Source passed to read/edit/write is data, not execution. Inspect only
  // direct shell execution and codemode wrappers that can execute shell tools.
  pi.on("tool_call", async (event) => {
    if (!["bash", "codemode"].includes(event.toolName)) return;
    if (!bypassesGate(JSON.stringify(event.input), [...started.values()].map((t) => t.terminalId))) return;
    return { block: true, reason: "Raw input may target a managed console. Use console_send for exact-text approval, or an explicit unrelated Herdr terminal ID for other terminal work." };
  });
  pi.on("session_shutdown", async (_event, ctx) => {
    const owned = [...started.values()];
    const results = await Promise.allSettled(owned.map(async (t) => {
      await close(t);
    }));
    const failed = owned.filter((_t, i) => results[i].status === "rejected");
    if (failed.length && ctx.hasUI) ctx.ui.notify(`Console cleanup not confirmed; inspect these Herdr terminals manually: ${failed.map(recovery).join("; ")}`, "warning");
  });
}
