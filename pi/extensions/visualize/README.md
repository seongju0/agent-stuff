# Native visual cards

`render_visual` displays supplied information as comparison, before/after change,
or numeric-trend cards. Prefer prose or Markdown tables when clearer; use native
Mermaid for relationships and sequences. The tool presents claims—it does not
verify them or perform the actions shown.

## Use

Developed against Pi 1.7.0 and Node 26+. Copy this whole directory into a Pi extension
directory, or register `index.ts` through normal Pi configuration. No extra
packages or fonts are needed. Installation and reload are separate user actions.

- `comparison`: alternatives, criteria and values.
- `change`: labeled before/after areas, with optional impacts and references.
- `trend`: labeled numeric values as nonnegative bars or a signed sparkline.

Supply `{title, takeaway, card}`; see [examples.ts](examples.ts) for complete inputs
and [schema.ts](schema.ts) for validation and limits. Omit unused optional fields;
never send null. In TUI, `/visuals` previews three hypothetical examples without model calls.

## Limits

Cards adapt to terminal width; expand them to see all bounded content. Oversized
inputs are rejected, not silently truncated. Data is literal text, not executable
Markdown or layout code.

Keep a useful prose takeaway: `/copy` copies assistant text, not tool cards.
Results retain complete plain text and a versioned spec for native replay/export;
clients without the renderer receive text. HTML export uses a fixed terminal
width, not browser-responsive graphics. No separate store or terminal engine is added.

## Checks

Run `npm test`, or `node pi/extensions/visualize/tests/test.mjs` for focused checks.
Set `PI_TEST_PACKAGE_ROOT` if global npm resolution points at a different Pi.
Tests cover native layout, validation, replay/export and gallery behavior—not
live font appearance or clipboard interaction. [Native Mermaid notes](../../mermaid.md)
and checks are independent of this tool.
