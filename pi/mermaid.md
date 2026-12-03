# Native Mermaid

Pi owns Mermaid rendering; no styling extension is required. Portable authoring
guidance lives in [the Mermaid skill](../core/skills/mermaid/SKILL.md).

Verified with Pi 1.7.0 / lovely-mermaid 0.3.3:
- Use top-level fenced `mermaid` blocks outside lists and blockquotes.
- Unsupported syntax, warnings or width overflow can retain source. Completed
  streaming output can revert earlier art to source; do not suppress warnings.
- In sequence messages, raw semicolons and `#59;` split statements. Prefer commas
  when equivalent. Whole-label double quotes protect semicolons but stay visible.
- Basic state diagrams work, but state notes are silently omitted even without
  warnings. Put consequential guards/effects in visible labels or nearby prose.
- Correct syntax does not guarantee width fit. Shorten labels or split focused
  scenarios without losing conditions; use actual content-width diagnostics.

Run `node pi/tests/mermaid.test.mjs` or `npm test`. Checks use the installed native
parser, transformer and Markdown components; they do not prove live pane appearance.
