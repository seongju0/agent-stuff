// Native Pi compatibility checks; no custom styling extension, model or live state.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.env.PI_TEST_PACKAGE_ROOT ?? join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "@earendil-works/pi-coding-agent");
const moduleAt = path => import(pathToFileURL(join(root, path)));
const { Markdown } = await moduleAt("node_modules/@earendil-works/pi-tui/dist/index.js");
const { initTheme, theme, getMarkdownTheme } = await moduleAt("dist/modes/interactive/theme/theme.js");
const { createMermaidMarkdownTransformer } = await moduleAt("dist/modes/interactive/components/mermaid.js");
const { render: renderMermaid } = await moduleAt("node_modules/lovely-mermaid/dist/index.js");
const strip = text => text.replace(/\x1b\[[0-9;]*m/g, "");
const context = { messageType: "assistant", isStreaming: false, availableWidth: 80 };
initTheme("dark", false);

// Characterize native eligibility/fallback, not an attribution of any user's failure.
const fence = body => `\`\`\`mermaid\n${body}\n\`\`\``;
const baseline = "flowchart TD\nA[Start] --> B[Finish]";
const topLevel = fence(baseline);
const art = renderMermaid(baseline);
assert.ok(art && !art.warnings.length);
const native = mode => createMermaidMarkdownTransformer({ getMode: () => mode, theme });
for (const streaming of [false, true]) assert.equal(native("off")(topLevel, { ...context, isStreaming: streaming }), topLevel);
assert.equal(native("final")(topLevel, { ...context, isStreaming: true }), topLevel);
for (const [mode, streaming] of [["final", false], ["streaming", true], ["streaming", false]]) {
  const output = native(mode)(topLevel, { ...context, isStreaming: streaming, availableWidth: art.width });
  assert.doesNotMatch(output, /```mermaid/);
  const view = new Markdown(output, 0, 0, getMarkdownTheme()).render(100).join("\n");
  assert.match(strip(view), /Start/);
  assert.match(strip(view), /Finish/);
}
const sequence = fence("sequenceDiagram\nparticipant A as Caller\nparticipant B as Worker\nA->>B: Request\nB-->>A: Accepted");
const sequenceArt = native("final")(sequence, { ...context, availableWidth: 200 });
assert.doesNotMatch(sequenceArt, /```mermaid/);
// Basic state labels survive the real native path; notes are silently unsupported.
const stateBody = "stateDiagram-v2\n[*] --> Draft\nDraft --> Submitted: submit [valid] / save\nDraft --> Draft: submit [invalid] / report\nSubmitted --> [*]";
const notedState = stateBody + "\nnote right of Draft: Unshown annotation";
const stateArt = renderMermaid(notedState);
assert.ok(stateArt && !stateArt.warnings.length);
assert.ok(!stateArt.plain.join("\n").includes("Unshown annotation"), "native state notes are not drawn, even without warnings");
const stateOutput = native("final")(fence(notedState), { ...context, availableWidth: 200 });
assert.doesNotMatch(stateOutput, /```mermaid/);
const stateView = strip(new Markdown(stateOutput, 0, 0, getMarkdownTheme()).render(200).join("\n"));
for (const label of ["Draft", "Submitted", "submit [valid] / save", "submit [invalid] / report"]) assert.ok(stateView.includes(label), label);
assert.ok(!stateView.includes("Unshown annotation"));
// Sequence punctuation loss must retain complete source, not silently show truncated art.
const messageSequence = label => `sequenceDiagram\nparticipant A as Caller\nparticipant B as Worker\nA->>B: ${label}`;
for (const label of ["Update; save result", "Update#59; save result"]) {
  const body = messageSequence(label);
  const parsed = renderMermaid(body);
  assert.ok(parsed && parsed.warnings.length, "native parser must expose the dropped fragment");
  assert.ok(!parsed.plain.join("\n").includes("save result"), "fixture must actually lose text in art");
  for (const mode of ["final", "streaming"]) {
    const output = native(mode)(fence(body), { ...context, availableWidth: 200 });
    assert.ok(output.includes(fence(body)), "completed fallback must retain the entire message");
    assert.match(strip(output), /Mermaid diagram not rendered:/);
  }
}
for (const label of ["Update, save result", '"Update; save result"']) {
  const body = messageSequence(label);
  const parsed = renderMermaid(body);
  assert.ok(parsed && !parsed.warnings.length);
  const output = native("final")(fence(body), { ...context, availableWidth: 200 });
  assert.doesNotMatch(output, /```mermaid/);
  assert.ok(parsed.plain.join("\n").includes(label), "all message text, including quotes, stays visible");
  assert.match(strip(new Markdown(output, 0, 0, getMarkdownTheme()).render(200).join("\n")), /save result/);
}
// Syntax fixes alone cannot solve layout. Keep the same actors/order/outcomes when compacting.
const verboseSequence = "sequenceDiagram\nparticipant A as Calling application\nparticipant B as Persistence service\nA->>B: Check request prerequisites, then save the result\nB-->>A: Save confirmed, return the accepted result";
const compactSequence = "sequenceDiagram\nparticipant A as Caller\nparticipant B as Store\nA->>B: Check, then save\nB-->>A: Saved, return result";
const wideArt = renderMermaid(verboseSequence);
const compactArt = renderMermaid(compactSequence);
assert.ok(wideArt && compactArt && !wideArt.warnings.length && !compactArt.warnings.length);
assert.ok(compactArt.width <= 60 && wideArt.width > 60, "generic fixture must straddle the content budget");
const wideFallback = native("final")(fence(verboseSequence), { ...context, availableWidth: 60 });
assert.ok(wideFallback.includes(fence(verboseSequence)));
assert.match(strip(wideFallback), /columns, 60 available/);
for (const width of [60, compactArt.width]) {
  const output = native("final")(fence(compactSequence), { ...context, availableWidth: width });
  assert.doesNotMatch(output, /```mermaid/);
  const view = strip(new Markdown(output, 0, 0, getMarkdownTheme()).render(width).join("\n"));
  for (const label of ["Caller", "Store", "Check, then save", "Saved, return result"]) assert.ok(view.includes(label), label);
}
const compactNarrow = native("final")(fence(compactSequence), { ...context, availableWidth: compactArt.width - 1 });
assert.ok(compactNarrow.includes(fence(compactSequence)));
assert.match(strip(compactNarrow), /Mermaid diagram not rendered:/);
const unfinished = "flowchart TD\nA --> B\nB -->";
const warned = renderMermaid(unfinished);
assert.ok(warned && warned.warnings.length, "fixture must really produce art with a warning");
const partialArt = native("streaming")(fence(unfinished), { ...context, availableWidth: 200, isStreaming: true });
const finalWarning = native("streaming")(fence(unfinished), { ...context, availableWidth: 200 });
assert.doesNotMatch(partialArt, /```mermaid/);
assert.ok(finalWarning.includes(fence(unfinished)));
assert.match(strip(finalWarning), /Mermaid diagram not rendered:/);
const unsupported = fence("gantt\n title Example");
assert.equal(renderMermaid("gantt\n title Example"), null);
for (const input of [unsupported, topLevel.split("\n").map(line => `> ${line}`).join("\n"), `- Diagram\n\n${topLevel.split("\n").map(line => `    ${line}`).join("\n")}`]) {
  assert.equal(native("final")(input, context), input);
}
const tooNarrow = native("final")(topLevel, { ...context, availableWidth: art.width - 1 });
assert.ok(tooNarrow.includes(topLevel));
assert.match(strip(tooNarrow), new RegExp(`needs ${art.width} columns, ${art.width - 1} available`));
const widthsSeen = [];
const reflow = new Markdown(topLevel, 0, 0, getMarkdownTheme(), undefined, { transform: (text, availableWidth) => {
  widthsSeen.push(availableWidth);
  return native("final")(text, { ...context, availableWidth });
} });
assert.match(strip(reflow.render(art.width - 1).join("\n")), /Mermaid/);
assert.doesNotMatch(strip(reflow.render(200).join("\n")), /not rendered/);
assert.ok(widthsSeen[0] < widthsSeen.at(-1));

console.log("native Mermaid passed: mode/fence eligibility, complete warning/width fallback, sequence text and state labels/note limits");
