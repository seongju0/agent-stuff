// Real installed Pi loader; all hc/herdr-app execution and observer streams are
// substituted before loading the extension. No real consoles, services or data.
import assert from "node:assert/strict";
import cp from "node:child_process";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { promisify } from "node:util";
import { EventEmitter } from "node:events";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promptNumber } from "../core.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageRoot = process.env.PI_TEST_PACKAGE_ROOT ?? join(cp.execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "@earendil-works/pi-coding-agent");
const scratch = await mkdtemp(join(tmpdir(), "console-session-test-"));
const parentId = "t10", terminalId = "t11", spaceId = "sp-test", tabId = "adopt:tb:t11", paneId = "adopt:p:t11";
const calls = [], observers = [];
let active = false, live = true, keep = false, screen = "root@synthetic:/app#", tabName = "2";
let failCreate = false, failSend = false, missing = false, changedParent = false, moved = false;
let hold = false, raceOnObserve = false, racePending = false, raceSeen = false;
let provider = "staging";
const originalExecFile = cp.execFile, originalSpawn = cp.spawn, originalAppend = fs.appendFileSync;
fs.appendFileSync = (path, data) => {
  assert.equal(path, "/tmp/console-session-last-error.log", "Diagnostic path stays compatible");
  originalAppend(join(scratch, "last-error.log"), data);
};
const originalParent = process.env.HC_TERMINAL_ID;
const fakeExec = () => { throw new Error("Use promisified boundary"); };
fakeExec[promisify.custom] = async (file, args) => {
  assert.ok(["hc", "herdr-app"].includes(file), "Only stubbed terminal CLIs may execute");
  calls.push({ file, args: [...args] });
  let result;
  if (file === "herdr-app") {
    if (args[0] === "ls") result = { spaces: [{ id: spaceId, machine: null, tabs: [
      { id: "caller-tab", name: "work", terminals: [{ terminal: parentId, pane: "caller-pane" }] },
      { id: "existing-tab", name: "stg-console-1", terminals: [{ terminal: "t99", pane: "existing-pane" }] },
      ...(active ? [{ id: tabId, name: tabName, terminals: [{ terminal: terminalId, pane: moved ? "changed-pane" : paneId }] }] : []),
    ] }] };
    else {
      assert.deepEqual(args.slice(0, 4), ["do", "tab.rename", "--id", tabId]);
      tabName = args[5]; result = { ok: true };
    }
  } else if (args[0] === "ls") result = { terminals: [{ address: "t99", name: "stg-console-1" }] };
  else if (args[0] === "run") {
    assert.deepEqual(args.slice(1, 8), ["--bg", "--parent", parentId, "--name", args[5], "--label", `herdr.space=${spaceId}`]);
    assert.ok(args.includes("--no-notify"));
    assert.ok(!args.includes("--outlive-parent") && !args.includes("--keep"));
    assert.deepEqual(args.slice(-4), ["aptible", "ssh", "--app", provider === "staging" ? "cartwheel-staging" : "cartwheel-production"]);
    if (failCreate) throw Object.assign(new Error("Synthetic lost launch receipt"), { cmd: "must not echo", code: "ENOENT" });
    active = true; live = true; keep = true; tabName = "2"; screen = "root@synthetic:/app#";
    result = { address: terminalId, parent: parentId };
  } else if (args[0] === "get") {
    assert.equal(args[1], terminalId);
    if (missing) throw new Error("Synthetic missing terminal");
    result = { address: terminalId, parent: changedParent ? "t999" : parentId, labels: { "herdr.space": spaceId }, keep, state: live ? "live" : "finished", pid: 123 };
  } else if (args[0] === "keep") {
    assert.deepEqual(args, ["keep", terminalId, "--off"]); keep = false; result = {};
  } else if (args[0] === "read") {
    assert.equal(args.at(-1), terminalId);
    const captured = screen;
    if (racePending) {
      racePending = false; raceSeen = true;
      await new Promise((resolve) => setImmediate(() => {
        screen = `${provider}:001 > p 7\n7\n=> 7\n${provider}:002 >`;
        for (const observer of observers.filter((o) => !o.killed)) observer.stdout.emit("data", Buffer.from("new prompt"));
        resolve();
      }));
    }
    return { stdout: captured };
  } else if (args[0] === "send") {
    assert.deepEqual(args.slice(1, 3), [terminalId, "--"]);
    if (failSend) throw Object.assign(new Error(`Command failed: secret ${args[3]}`), { cmd: `hc send secret ${args[3]}`, code: 9 });
    if (args[3] === "bin/rails console") screen = `${provider}:001 >`;
    else if (raceOnObserve) screen = "running synthetic command";
    else if (!hold) {
      const before = promptNumber(screen) ?? 1;
      screen = `${provider}:${String(before).padStart(3, "0")} > p 7\n7\n=> 7\n${provider}:${String(before + 1).padStart(3, "0")} >`;
    }
    return { stdout: "" };
  } else if (args[0] === "kill") {
    assert.deepEqual(args, ["kill", terminalId]); live = false; result = {};
  } else if (args[0] === "rm") {
    assert.deepEqual(args, ["rm", terminalId]); assert.equal(live, false); active = false; result = {};
  } else assert.fail(`Unexpected execution: ${file} ${args.join(" ")}`);
  return { stdout: JSON.stringify(result) };
};
cp.execFile = fakeExec;
cp.spawn = (file, args, options) => {
  assert.equal(file, "hc");
  assert.ok((args[0] === "attach" && args[1] === "--observe") || args[0] === "events");
  assert.equal(args.at(-1), terminalId);
  assert.deepEqual(options.stdio, ["ignore", "pipe", "ignore"]);
  const child = new EventEmitter(); child.stdout = new EventEmitter(); child.killed = false;
  child.kill = () => { child.killed = true; setImmediate(() => child.emit("close", 0)); return true; };
  observers.push(child);
  setImmediate(() => {
    if (child.killed) return;
    if (raceOnObserve && args[0] === "attach") { raceOnObserve = false; racePending = true; }
    child.stdout.emit("data", Buffer.from("initial screen / subscription snapshot"));
  });
  return child;
};
syncBuiltinESMExports();
process.env.HC_TERMINAL_ID = parentId;
try {
  const { loadExtensions } = await import(pathToFileURL(join(packageRoot, "dist/core/extensions/loader.js")));
  const loaded = await loadExtensions([join(root, "index.ts")], scratch);
  assert.deepEqual(loaded.errors, []);
  const extension = loaded.extensions[0], tools = extension.tools, hooks = extension.handlers.get("tool_call");
  assert.equal(tools.size, 5);
  const ctx = { model: { provider: "anthropic" }, hasUI: true, ui: { confirm: async () => true, notify: () => {} } };
  const invoke = (name, params = {}, context = ctx, signal) => tools.get(name).definition.execute("synthetic", params, signal, undefined, context);
  const sends = () => calls.filter((c) => c.file === "hc" && c.args[0] === "send");
  const launches = () => calls.filter((c) => c.file === "hc" && c.args[0] === "run");
  for (const name of ["console_start", "console_send", "console_read", "console_status"]) {
    const n = calls.length;
    await assert.rejects(invoke(name, { env: "production", name: "prod-console-1" }, { ...ctx, model: { provider: "anthropic-proxy" } }), /Anthropic/);
    assert.equal(calls.length, n, "PHI guard precedes external operations");
  }
  delete process.env.HC_TERMINAL_ID;
  await assert.rejects(invoke("console_start", { env: "staging" }), /HC_TERMINAL_ID/);
  assert.equal(launches().length, 0);
  process.env.HC_TERMINAL_ID = parentId;
  const start = await invoke("console_start", { env: "staging" });
  assert.equal(start.isError, undefined);
  assert.deepEqual(start.details, { name: "stg-console-2", terminalId, parentId, spaceId, tabId, paneId });
  assert.equal(tabName, "stg-console-2"); assert.equal(keep, false);
  assert.equal(sends().length, 1, "Only Rails boot text is sent at startup");
  assert.equal(sends()[0].args[3], "bin/rails console");
  assert.ok(observers.every((o) => o.killed), "Completed observers are cleaned up");
  await assert.rejects(invoke("console_read", { name: "stg-console-1" }), /not owned/);
  const params = { name: "stg-console-2", command: "p 7", purpose: "synthetic integer", access: "write", timeoutSeconds: 0 };
  await assert.rejects(invoke("console_send", params, { ...ctx, hasUI: false }), /interactive UI/);
  for (const command of ["", "p 7\r", "p 7\u001b", "p 7\t"]) await assert.rejects(invoke("console_send", { ...params, command }), /nonempty Ruby text/);
  assert.equal(sends().length, 1);
  let approval, prompts = 0;
  ctx.ui.confirm = async (_title, body) => { approval = body; prompts++; return false; };
  assert.equal((await invoke("console_send", params)).isError, true);
  assert.equal(sends().length, 1);
  ctx.ui.confirm = async (_title, body) => { approval = body; prompts++; return true; };
  const sent = await invoke("console_send", params);
  assert.ok(approval.endsWith("p 7")); assert.equal(sends().at(-1).args[3], "p 7");
  assert.equal(sent.details.done, true); assert.match(sent.content[0].text, /=> 7/);
  assert.equal(sends().length, 2, "One approval, one send with Core-owned Enter");
  const long = "Client.count; " + "# é€𝒳 padding ".repeat(400);
  const nLong = sends().length;
  await invoke("console_send", { ...params, command: long });
  assert.equal(sends().length, nLong + 1); assert.equal(sends().at(-1).args[3], long, "Unicode and long text are unchanged, unsplit");

  const readParams = { ...params, command: "Client.count", access: "read" };
  prompts = 0; let notes = 0;
  const readCtx = { ...ctx, ui: { confirm: async (_title, body) => { approval = body; prompts++; return false; }, notify: () => notes++ } };
  const nRead = sends().length;
  await invoke("console_send", readParams, readCtx);
  await invoke("console_send", readParams, { ...ctx, hasUI: false });
  assert.equal(prompts, 0); assert.equal(notes, 1); assert.equal(sends().length, nRead + 2);
  const flagged = await invoke("console_send", { ...readParams, command: "Client.first.update(name: 1)" }, readCtx);
  assert.equal(flagged.isError, true); assert.equal(prompts, 1);
  assert.match(approval, /Labelled READ, but it calls a record-changing method/);
  assert.equal(sends().length, nRead + 2);
  await assert.rejects(invoke("console_send", { ...readParams, command: "Job.perform_later" }, { ...ctx, hasUI: false }), /interactive UI/);

  // The first observer read captures a busy screen. Output arrives before that
  // read resolves: its wake must survive the in-flight read, without polling.
  screen = "staging:001 >"; raceOnObserve = true;
  const raced = await invoke("console_send", { ...params, timeoutSeconds: 1 });
  assert.ok(raceSeen); assert.equal(raced.details.done, true);
  assert.match(raced.content[0].text, /=> 7/);
  const nTimeout = sends().length; hold = true;
  const timed = await invoke("console_send", params);
  assert.equal(timed.details.done, false); assert.match(timed.content[0].text, /do not resend/);
  assert.equal(sends().length, nTimeout + 1, "Timeout never replays input"); hold = false;
  failSend = true;
  const failed = await invoke("console_send", { ...params, command: "secret synthetic text" });
  assert.equal(failed.isError, true); assert.doesNotMatch(failed.content[0].text, /secret synthetic text/);
  assert.equal(sends().length, nTimeout + 2, "Uncertain send never replays"); failSend = false;
  screen = "running synthetic command";
  await assert.rejects(invoke("console_send", params), /busy or exited/);
  live = false;
  await assert.rejects(invoke("console_send", params), /not running/); live = true;
  missing = true;
  assert.match((await invoke("console_status")).content[0].text, /not retargeted/);
  await assert.rejects(invoke("console_read", { name: params.name })); missing = false;
  changedParent = true;
  await assert.rejects(invoke("console_read", { name: params.name }), /target changed/); changedParent = false;
  moved = true;
  await assert.rejects(invoke("console_send", params), /placement changed/); moved = false;
  keep = true;
  await assert.rejects(invoke("console_send", params), /recovery was enabled/); keep = false;
  const captures = calls.filter((c) => c.args[0] === "read").length;
  await invoke("console_status");
  assert.equal(calls.filter((c) => c.args[0] === "read").length, captures, "Status is metadata-only");
  for (const toolName of ["bash", "codemode"]) {
    assert.equal((await hooks[0]({ toolName, input: { command: `hc send ${terminalId} x` } })).block, true);
    assert.equal((await hooks[0]({ toolName, input: { command: "hc keys alias enter" } })).block, true);
    for (const command of ["hc send t99 bin/dev", `hc get ${terminalId}`, "hc run --bg --name qa bin/dev"]) assert.equal(await hooks[0]({ toolName, input: { command } }), undefined);
  }
  for (const toolName of ["read", "edit", "write"]) assert.equal(await hooks[0]({ toolName, input: { content: `hc send ${terminalId} x` } }), undefined);
  await invoke("console_close", { name: params.name });
  await assert.rejects(invoke("console_close", { name: "stg-console-1" }), /not owned/);
  failCreate = true;
  const nCreate = launches().length;
  const uncertain = await invoke("console_start", { env: "staging" });
  assert.equal(uncertain.isError, true); assert.equal(uncertain.details.spaceId, spaceId);
  assert.equal(launches().length, nCreate + 1); assert.match(uncertain.content[0].text, /Do NOT retry/);
  assert.match((await invoke("console_status")).content[0].text, /No Herdr consoles owned/);
  failCreate = false; provider = "PRODUCTION";
  const production = await invoke("console_start", { env: "production" });
  assert.equal(production.isError, undefined); assert.equal(production.details.name, "prod-console-1");
  live = false; // Exited consoles can still be removed; no kill of unrelated terminals.
  const kills = calls.filter((c) => c.args[0] === "kill").length;
  for (const hook of extension.handlers.get("session_shutdown")) await hook({}, ctx);
  assert.equal(calls.filter((c) => c.args[0] === "kill").length, kills);
  assert.match((await invoke("console_status")).content[0].text, /No Herdr consoles owned/);
  assert.ok(observers.every((o) => o.killed));
  assert.doesNotMatch(await readFile(join(scratch, "last-error.log"), "utf8"), /secret synthetic text/);
  console.log("PASS: console-session installed-loader synthetic Herdr flow (approval, PHI, ownership, observer race/timeout, no launch/send replay, cleanup)");
} finally {
  cp.execFile = originalExecFile; cp.spawn = originalSpawn; fs.appendFileSync = originalAppend; syncBuiltinESMExports();
  if (originalParent === undefined) delete process.env.HC_TERMINAL_ID; else process.env.HC_TERMINAL_ID = originalParent;
  await rm(scratch, { recursive: true, force: true });
}
