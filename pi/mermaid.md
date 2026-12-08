# Mermaid in Pi and native chat

Choose by display, not backend: Pi's TUI and herdr-chat use different
renderers. Neither needs a styling extension. For portable authoring, use
[the Mermaid skill](../core/skills/mermaid/SKILL.md).

## Pi terminal UI

Verified with Pi 1.7.0 / lovely-mermaid 0.3.3:

- Put fenced `mermaid` blocks outside lists and blockquotes.
- Unsupported syntax, warnings or overflow can retain source. Streaming art may
  revert to source at completion; do not suppress warnings.
- Raw semicolons and `#59;` split sequence messages. Prefer commas when equivalent;
  whole-label double quotes protect semicolons but remain visible.
- Basic states render, but notes can disappear without warnings. Keep critical
  guards/effects in labels or adjacent prose.
- Fit depends on layout. Use actual content-width diagnostics; shorten labels or
  split scenarios without losing conditions.

Run `node pi/tests/mermaid.test.mjs` or `npm test` for Pi's terminal component
checks; they do not prove live pane or native-chat appearance.

## herdr-chat native chat

The host uses **beautiful-mermaid** to prepare theme-colored SVG, not Pi's terminal
renderer. Do not transfer terminal workarounds or width diagnostics to this surface.

Host checks with beautiful-mermaid 1.1.3:

- Basic flowchart, sequence, state, class, ER and XY-chart examples produced SVG;
  `pie`, `gantt` and `mindmap` fell back to source with an error.
- While streaming, open fences stay source; closed fences can render. Final
  completion also renders an unterminated fence. Still author balanced fences.
- Unknown sequence statements, an unclosed `alt` frame and a tested one-line state
  note disappeared without warnings. Balance `alt` / `else` / `end` and compare
  important labels/branches with the source. Never put critical guards/effects
  solely in notes.
- In sequence messages, raw semicolons survived; `#59;` stayed literal. A
  sequence-label `<br/>` produced text spans; broader HTML support is unproved.

Let the host style SVG; do not rely on browser CSS, external fonts, HTML labels or
initialization directives. Host failures can return ASCII/source with an error;
that can indicate unsupported features or limits, not invalid standard syntax.
Diagnose with the existing target renderer, not a newly installed engine.

The native view offers source, copy and enlargement controls. It fits the column
and caps image height at 640 logical pixels. Keep diagrams compact and check label
readability at the actual pane width—not shell columns.

For comparisons, before/after areas and trends, consider
[`render_visual`](extensions/visualize/README.md) when available and clearer than
prose/tables. Bars are nonnegative; signed sparklines can cross zero. Card labels
are literal text, not Markdown, HTML or Mermaid. Keep a self-contained
text/table/diagram equivalent for PRs and other clients.

Host tests verify generation and fallback, not final native appearance or control/
clipboard behavior. Successful SVG, tool calls or visible controls alone are not
acceptance proof.
