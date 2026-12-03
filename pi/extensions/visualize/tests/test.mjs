// Real Pi loader, schema caller, tool shell, session replay and HTML export; no model/services.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { examples } from "../examples.ts";

const directory = dirname(dirname(fileURLToPath(import.meta.url)));
const root = process.env.PI_TEST_PACKAGE_ROOT ?? join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "@earendil-works/pi-coding-agent");
const moduleAt = path => import(pathToFileURL(join(root, path)));
const { loadExtensions, createExtensionRuntime } = await moduleAt("dist/core/extensions/loader.js");
const themes = await moduleAt("dist/modes/interactive/theme/theme.js");
const { visibleWidth, stripTerminalSequences, TuiMainScreen } = await moduleAt("node_modules/@earendil-works/pi-tui/dist/index.js");
const { KeybindingsManager } = await moduleAt("dist/core/keybindings.js");
const { validateToolArguments } = await moduleAt("node_modules/@earendil-works/pi-ai/dist/utils/validation.js");
const { ToolExecutionComponent } = await moduleAt("dist/modes/interactive/components/tool-execution.js");
const { SessionManager } = await moduleAt("dist/core/session-manager.js");
const { createToolHtmlRenderer } = await moduleAt("dist/core/export-html/tool-renderer.js");
const { exportSessionToHtml } = await moduleAt("dist/core/export-html/index.js");
const scratch = await mkdtemp(join(tmpdir(), "pi-visualize-"));
const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
process.env.PI_CODING_AGENT_DIR = scratch;
const plain = lines => stripTerminalSequences(lines.join("\n"));
const widthsFit = (component, width) => {
  const lines = component.render(width);
  for (const line of lines) assert.ok(visibleWidth(line) <= width, `${visibleWidth(line)} > ${width}: ${stripTerminalSequences(line)}`);
  return plain(lines);
};
const renderContext = (overrides = {}) => ({ argsComplete: true, isPartial: false, isError: false, outputPad: 1, keyHint: () => "expand tool", ...overrides });
let ui;

try {
  themes.initTheme("dark", false);
  const loaded = await loadExtensions([join(directory, "index.ts")], scratch, undefined, createExtensionRuntime());
  assert.deepEqual(loaded.errors, []);
  const extension = loaded.extensions[0];
  assert.deepEqual([...extension.tools.keys()], ["render_visual"]);
  assert.deepEqual([...extension.commands.keys()], ["visuals"]);
  assert.equal(extension.handlers.size, 0); // No lifecycle hooks or duplicate session/store owner.
  const tool = extension.tools.get("render_visual").definition;
  assert.equal(tool.parameters.type, "object");
  assert.equal(tool.renderShell, undefined);
  assert.equal(tool.annotations.readOnlyHint, true);
  const ctx = { mode: "print", cwd: scratch };
  const call = async input => {
    const args = validateToolArguments(tool, { id: "example", name: tool.name, arguments: input });
    return tool.execute("example", args, undefined, undefined, ctx);
  };
  const render = (result, expanded = true, context = {}) => tool.renderResult(result, { expanded, isPartial: false }, themes.theme, renderContext(context));
  const results = [];
  for (const example of examples) {
    const before = structuredClone(example);
    const result = await call(example);
    assert.equal(result.isError, undefined);
    assert.deepEqual(result.details, { version: 1, spec: example });
    assert.match(result.content[0].text, new RegExp(example.title));
    assert.ok(result.content[0].text.includes(example.takeaway));
    assert.ok(Buffer.byteLength(result.content[0].text, "utf8") <= 32768);
    assert.ok(result.content[0].text.split("\n").length <= 400);
    assert.deepEqual(example, before);
    results.push(result);
  }
  assert.match(results[0].content[0].text, /Queued: Acceptance only/);
  assert.match(results[1].content[0].text, /References: Illustration only/);
  assert.match(results[2].content[0].text, /E: 18 ms/);
  assert.deepEqual(await readdir(scratch), []); // Pure tool calls never create a store/file.

  // Host coercion is real; persisted details later do not inherit that coercion.
  const coerced = structuredClone(examples[1]);
  coerced.title = null;
  coerced.card.areas[0].impact = null;
  coerced.card.areas[0].references = null;
  const cleaned = await call(coerced);
  assert.equal(cleaned.details.spec.title, "null");
  assert.equal(cleaned.details.spec.card.areas[0].impact, "null"); // Explicit Pi 1.7.0 compatibility alert, not a desired custom coercion.
  assert.deepEqual(cleaned.details.spec.card.areas[0].references, ["null"]);
  assert.ok(tool.promptGuidelines.some(line => /never send null/.test(line)));
  const body = structuredClone(examples[1]);
  body.card.areas[0].before = "First\r\nSecond\tvalue";
  body.card.areas[0].references = [];
  const normalizedBody = (await call(body)).details.spec.card.areas[0];
  assert.equal(normalizedBody.before, "First\nSecond value");
  assert.equal(normalizedBody.references, undefined);
  const numeric = structuredClone(examples[2]);
  numeric.card.data[0].value = "12";
  assert.equal((await call(numeric)).details.spec.card.data[0].value, 12);
  const invalid = [];
  const bad = (base, reason, change) => { const copy = structuredClone(base); change(copy); invalid.push({ input: copy, reason }); };
  bad(examples[0], /rows\[0\]\.values must match/, s => s.card.rows[0].values.push("Extra"));
  bad(examples[0], /control characters/, s => s.title = "Unsafe\x1b[31m");
  bad(examples[0], /single-line/, s => s.title = "Two\nlines");
  bad(examples[0], /must not be blank/, s => s.takeaway = "   ");
  bad(examples[2], /Invalid visual spec|finite/, s => s.card.data[0].value = Infinity);
  bad(examples[2], /nonnegative/, s => { s.card.style = "bars"; s.card.data[0].value = -1; });
  bad(examples[2], /at least 2 points/, s => s.card.data = s.card.data.slice(0, 1));
  bad(examples[0], /12 lines/, s => s.card.rows[0].values[0] = Array(13).fill("x").join("\n"));
  bad(examples[0], /400 lines/, s => { s.card.options = ["A", "B", "C", "D"]; s.card.rows = Array.from({ length: 12 }, (_, i) => ({ criterion: `Line ${i}`, values: Array(4).fill(Array(12).fill("x").join("\n")) })); });
  bad(examples[0], /16384 UTF-8 bytes/, s => s.card.rows = Array.from({ length: 12 }, (_, i) => ({ criterion: `Bytes ${i}`, values: ["界".repeat(300), "界".repeat(300)] })));
  bad(examples[0], /Invalid visual spec/, s => s.card.extra = true);
  for (const { input, reason } of invalid) {
    const output = await tool.execute("invalid", input, undefined, undefined, ctx);
    assert.equal(output.isError, true);
    assert.equal(output.details, undefined);
    assert.match(output.content[0].text, reason);
  }
  await assert.rejects(call({ ...examples[0], card: { kind: "unknown" } }), /Validation failed/);
  await assert.rejects(tool.execute("cancelled", examples[0], AbortSignal.abort(), undefined, ctx), /abort/i);

  // Actual consumers, including host shell padding and foreground-only styling.
  // Substitute only the terminal transport; Pi's TUI/component/layout code stays real.
  const terminal = {
    columns: 100, rows: 40, kittyProtocolActive: false,
    start() {}, stop() {}, async drainInput() {}, write() {}, moveBy() {},
    hideCursor() {}, showCursor() {}, clearLine() {}, clearFromCursor() {},
    clearScreen() {}, setTitle() {}, setProgress() {}, setProgramStatus() {},
  };
  ui = new TuiMainScreen(terminal);
  const many = structuredClone(examples[0]);
  many.card.rows = Array.from({ length: 7 }, (_, i) => ({ criterion: `Criterion ${i + 1}`, values: [`Value A ${i + 1}`, i === 6 ? "Expanded-only sentinel" : `Value B ${i + 1}`] }));
  const manyResult = await call(many);
  const long = structuredClone(examples[0]);
  long.card.options[0] = "選択肢 界";
  long.card.rows[0].values[0] = "Literal **not Markdown** and [[Done]] " + "long cell ".repeat(25);
  const bars = structuredClone(examples[2]);
  bars.card.style = "bars";
  bars.card.data = Array.from({ length: 9 }, (_, i) => ({ label: `Sample ${i + 1}`, value: i }));
  const zeros = structuredClone(bars); zeros.card.data.forEach(p => p.value = 0);
  const signed = structuredClone(examples[2]); signed.card.data = [{ label: "Low", value: -1e308 }, { label: "High", value: 1e308 }];
  const constant = structuredClone(examples[2]); constant.card.data.forEach(p => p.value = 4);
  const narrowSpark = structuredClone(examples[2]); narrowSpark.card.data = Array.from({ length: 32 }, (_, i) => ({ label: `Point ${i + 1}`, value: i }));
  const outputs = [...results, manyResult, ...await Promise.all([long, bars, zeros, signed, constant, narrowSpark].map(call))];
  for (const themeName of ["dark", "light"]) {
    themes.initTheme(themeName, false);
    for (const result of outputs) {
      const before = structuredClone(result);
      const component = new ToolExecutionComponent(tool.name, "render", result.details.spec, { showImages: false, outputPad: 2 }, tool, ui, scratch);
      component.setArgsComplete();
      component.markExecutionStarted();
      component.updateResult({ ...result, isError: false }, false);
      for (const expanded of [false, true]) {
        component.setExpanded(expanded);
        for (const width of [100, 60, 20]) {
          const text = widthsFit(component, width);
          assert.ok(text.includes(result.details.spec.title.split(" ")[0]));
          if (result === results[0] && width === 20) assert.match(text, /Queued:\s+Acceptance\s+only/);
          if (result === results[0] && width === 100) assert.ok(text.split("\n").some(line => /Inline.*Queued/.test(line)), "wide comparison keeps both option headers on one row");
        }
        component.invalidate();
        widthsFit(component, 60);
      }
      assert.deepEqual(result, before);
    }
  }
  assert.match(plain(render(manyResult, false).render(100)), /6 of 7 criteria shown/);
  assert.doesNotMatch(plain(render(manyResult, false).render(100)), /Expanded-only sentinel/);
  assert.match(plain(render(manyResult).render(100)), /Expanded-only sentinel/);
  const barsResult = await call(bars);
  const collapsedBars = plain(render(barsResult, false).render(80));
  assert.match(collapsedBars, /8 of 9 points shown/);
  assert.doesNotMatch(collapsedBars, /Sample 9/);
  assert.match(plain(render(barsResult).render(80)), /Sample 9: 8 ms/);
  assert.match(collapsedBars, /^Sample 8: 7 ms\n█{70}\n/m, "at width 80, value 7 scales against hidden maximum 8, not visible maximum 7");
  assert.match(plain(render(await call(long)).render(100)), /\*\*not Markdown\*\*/);
  assert.match(plain(render(await call(zeros)).render(100)), /min 0 · max 0/);
  const constantText = plain(render(await call(constant)).render(100));
  assert.match(constantText, /min 4 · max 4/);
  assert.match(constantText, /^▁▁▁▁▁$/m);
  assert.match(plain(render(await call(narrowSpark), false).render(20)), /Point 32: 31 ms/);
  assert.match(plain(render(await call(signed)).render(100)), /^▁█$/m);
  const errorShell = new ToolExecutionComponent(tool.name, "error", many, { showImages: false }, tool, ui, scratch);
  errorShell.updateResult({ content: [{ type: "text", text: "Rejected by tool" }], details: manyResult.details, isError: true }, false);
  assert.match(widthsFit(errorShell, 80), /Rejected by tool/);
  assert.doesNotMatch(widthsFit(errorShell, 80), /Criterion/); // Valid details must not bypass context.isError.
  errorShell.updateResult({ content: [{ type: "text", text: "Working" }], details: manyResult.details, isError: false }, true);
  assert.match(widthsFit(errorShell, 80), /Working/);
  assert.doesNotMatch(widthsFit(errorShell, 80), /Criterion/);
  assert.doesNotThrow(() => tool.renderCall({}, themes.theme, renderContext({ argsComplete: false })).render(20));
  assert.match(plain(tool.renderCall(many, themes.theme, renderContext({ isPartial: true })).render(80)), /render_visual · comparison/);
  for (const details of [{ version: 99, spec: many }, { version: 1, spec: numeric }, { version: 1, spec: {} }]) {
    const fallback = render({ content: [{ type: "text", text: "Legacy fallback\x1b[31m" }], details });
    assert.equal(plain(fallback.render(80)).trimEnd(), "Legacy fallback");
  }

  // Real session JSONL replay, then both real tool and whole-session HTML export.
  const sm = SessionManager.create(scratch, join(scratch, "sessions"));
  sm.appendMessage({ role: "user", content: "Compare the synthetic choices", timestamp: 1 });
  const assistant = (content, stopReason, timestamp) => ({ role: "assistant", content, api: "openai-responses", provider: "openai", model: "synthetic", usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason, timestamp });
  sm.appendMessage(assistant([{ type: "toolCall", id: "persisted", name: tool.name, arguments: many }], "toolUse", 2));
  sm.appendMessage({ role: "toolResult", toolCallId: "persisted", toolName: tool.name, ...manyResult, isError: false, timestamp: 3 });
  sm.appendMessage(assistant([{ type: "text", text: many.takeaway }], "stop", 4));
  const reopened = SessionManager.open(sm.getSessionFile());
  const storedResult = reopened.getBranch().find(entry => entry.type === "message" && entry.message.role === "toolResult").message;
  assert.deepEqual(storedResult.details, manyResult.details);
  assert.match(plain(render(storedResult).render(100)), /Expanded-only sentinel/);
  let executions = 0;
  const replayTool = { ...tool, execute() { executions++; throw new Error("must not execute on replay/export"); } };
  const htmlRenderer = createToolHtmlRenderer({ getToolRenderers: name => name === tool.name ? replayTool : undefined, theme: themes.theme, cwd: scratch });
  assert.match(htmlRenderer.renderCall("persisted", tool.name, many), /comparison/);
  const html = htmlRenderer.renderResult("persisted", tool.name, storedResult.content, storedResult.details, false);
  assert.ok(html.collapsed && html.expanded && html.collapsed !== html.expanded);
  assert.doesNotMatch(html.collapsed, /Expanded-only sentinel/);
  assert.match(html.expanded, /Expanded-only sentinel/);
  assert.doesNotMatch(html.expanded, /\x1b/);
  const outputPath = join(scratch, "export.html");
  await exportSessionToHtml(reopened, undefined, { outputPath, themeName: "light", toolRenderer: htmlRenderer });
  const document = await readFile(outputPath, "utf8");
  const encoded = document.match(/<script id="session-data" type="application\/json">([^<]+)<\/script>/)?.[1];
  assert.ok(encoded, "whole-session export contains serialized session data");
  const exported = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
  assert.match(exported.renderedTools.persisted.resultHtmlExpanded, /Expanded-only sentinel/);
  assert.doesNotMatch(exported.renderedTools.persisted.resultHtmlCollapsed, /Expanded-only sentinel/);
  assert.equal(executions, 0);

  // Gallery scripts only the external selection/input boundary; real native card rendering inside.
  const keys = new KeybindingsManager();
  const notices = [];
  const command = extension.commands.get("visuals");
  await command.handler("", { mode: "print", ui: { notify: text => notices.push(text) } });
  assert.match(notices[0], /requires TUI/);
  let opened = 0;
  await command.handler("", { mode: "tui", ui: { select: async () => undefined, custom() { throw new Error("cancel must not open"); } } });
  await command.handler("", { mode: "tui", ui: {
    select: async (_title, labels) => labels[0],
    custom: async (factory, options) => {
      opened++;
      assert.equal(options.overlay, true);
      let closed = false;
      const component = factory(ui, themes.theme, keys, () => { closed = true; });
      widthsFit(component, 60);
      component.handleInput("\x0f"); // native default app.tools.expand
      widthsFit(component, 20);
      component.handleInput("\x1b[B");
      component.invalidate();
      component.handleInput("\x1b");
      assert.equal(closed, true);
    },
  } });
  assert.equal(opened, 1);
  console.log("visualize passed: real loader/schema, text budgets, native shell/width/expansion/error, session replay, HTML export, gallery");
} finally {
  ui?.stop();
  if (previousAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
  await rm(scratch, { recursive: true, force: true });
}
