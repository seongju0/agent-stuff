# Native visual cards

One presentation tool, `render_visual`, turns supplied information into native Pi comparison, before/after change, or numeric-trend cards. It does **not** verify claims, inspect files, fetch data, change state or perform the actions depicted. Prose and simple Markdown tables remain preferable when clearer; relationship maps, workflows and sequences stay inline Mermaid.

## Adoption and dogfooding

Developed against Pi 1.7.0 and Node 26+. Uses Pi's public extension/TUI APIs, bundled `typebox`/`typebox/value` and `StringEnum`; no package installation, special font, terminal engine or external window.

Copy this **whole directory** under a Pi extension directory (for example `~/.pi/agent/extensions/visualize/`), preserving the sibling files. Alternatively register its `index.ts` through Pi's normal extension configuration. Preserve existing configuration; this repository does not install or reload it automatically. Activation/reload is a separate user action.

After activation, `/visuals` opens three clearly hypothetical examples without a model call. Choose one; use the displayed native close/expand keys. The small preview scrolls with the select-up/down bindings when needed. It does not persist messages or modify the session's data. Non-TUI command invocation produces a notice instead of opening UI.

## Choosing a view

| Question | Representation |
| --- | --- |
| A short answer or simple matrix | Prose or Markdown table; skip the tool |
| Compare several alternatives across criteria | `comparison`; columns stack when narrow |
| What changed, what stayed, and who is affected? | `change`; before/after stack when narrow |
| How do supplied numeric values compare? | `trend` with `bars` (nonnegative) |
| What is the shape of a short ordered numeric series? | `trend` with `sparkline` (signed values allowed) |
| Who connects to whom, in what order or branches? | Existing inline Mermaid, not this tool |

Keep one independently useful concise takeaway in assistant prose. The tool presents supplied claims; hypothetical data and uncertainty must be labeled by the author. It never infers a winner, approval, verification, significance, percentage or time semantics.

## Input contract

The root is `{title, takeaway, card}`, with no additional properties. `title` (120 characters) and `takeaway` (500) are nonblank, single-line text. `card.kind` selects one closed branch:

```json
{
  "title": "Hypothetical delivery choices",
  "takeaway": "Queued acceptance does not mean work has completed.",
  "card": {
    "kind": "comparison",
    "options": ["Inline", "Queued"],
    "rows": [
      {"criterion": "Caller waits for", "values": ["Work to finish", "Acceptance only"]}
    ]
  }
}
```

- **comparison:** 2–4 `options` (80 characters each), 1–12 `rows` with `criterion` (120) and `values` (600 per cell). Every row has exactly one value per option, in supplied order.
- **change:** 1–8 `areas`, each `{label, before, after, impact?, references?}`. Label is 120 characters; before/after/impact 600 each. References are 0–3 plain strings of 200 characters; empty arrays normalize to absent. References are displayed, never opened or certified as evidence. Explicitly describe absence for a new/deleted responsibility.
- **trend:** `{kind:"trend", style:"bars"|"sparkline", unit, data:[{label,value}]}`. Unit is 40 characters; 1–32 data labels of 80 characters, finite numeric values. Sparkline requires at least two points; bars reject negative values rather than taking absolute magnitude. All-zero bars and constant sparklines retain exact values. No interpolation/resampling or time-order inference.

Only comparison cells and change before/after/impact may be multiline, up to 12 lines each. All other text is single-line. CRLF/CR normalize to LF and tabs to spaces; blank values and other C0/C1/DEL/ESC controls are rejected. User text is literal, not Markdown, ANSI, HTML or an executable layout tree.

The normalized spec is limited to **16,384 UTF-8 bytes**. Its complete plain-text result must also fit **32,768 UTF-8 bytes and 400 lines**. Overflow is an actionable error, never silent truncation or external-file storage. A newline-dense payload can exceed the line budget even when small in bytes.

Pi validates/coerces tool arguments before execution: numeric strings may become numbers, and optional nulls/singletons follow the host schema's behavior. In Pi 1.7.0, `impact:null` can become the text `"null"`, `references:null` can become `["null"]`, and even required `title:null` can become `"null"`. These then look like supplied content. Omit unused optional fields; never send null, and supply meaningful required text. The model-facing tool guidance includes this rule; no special case silently deletes the literal string `"null"`. Restored details use strict validation with no type coercion.

See `schema.ts` for exact schema and normalization, and `examples.ts` for three reusable synthetic inputs.

## Display, copy and persistence

- Native tool shell owns padding and pending/error backgrounds. The card adds only foreground styles and responsive structure, with no global terminal/input ownership or cache.
- Collapsed comparisons show six criteria, changes three areas, bars eight points. Long cells show two wrapped preview lines. Any omission has a count or expansion hint; expanded cards wrap all bounded fields.
- Sparklines show every point when they fit; otherwise labeled values replace the glyph line, without resampling. Expanded output includes exact labels/values. Bar scaling uses the full input, including collapsed-away points.
- The normal tool result contains complete plain-text `content` and `details:{version:1,spec}`. Pi owns transcript persistence. Restore and export render the saved spec without re-executing the tool; there is no custom store or extra message.
- Print/RPC and clients without custom renderers receive that plain text. Unknown/malformed historical details and partial/error results fall back to safely displayed original content.
- `/copy` copies assistant prose, **not** the card. Terminal selection copies displayed text. Keep the prose takeaway meaningful on its own.
- Pi HTML export invokes native tool renderers at a fixed terminal width (normally 100 columns), converts ANSI to HTML, and includes collapsed/expanded views. This is not browser-responsive graphical layout. No clipboard override, image rendering or separate HTML renderer is installed.

## Verification

From the repository root with its supported Node and installed Pi:

```sh
node pi/extensions/visualize/tests/test.mjs
node pi/extensions/reply-visuals/tests/test.mjs
npm test
```

Set `PI_TEST_PACKAGE_ROOT` to the intended installed Pi package root if global npm resolution differs (for example after a terminal launcher changes PATH). Tests use temporary state and the real Pi loader, schema validator, tool component, SessionManager and HTML exporter, without model or service calls. The gallery test substitutes only selection/input transport; card/layout code is real.

These tests prove textual layout, values, error/expansion behavior and persistence/export—not actual font appearance, live clipboard, terminal focus or provider-specific declaration acceptance. Those remain manual dogfooding checks after separately authorized adoption. Mermaid characterization lives with [reply-visuals](../reply-visuals/README.md); an unreproduced rendering complaint is not an engine fix claim.
