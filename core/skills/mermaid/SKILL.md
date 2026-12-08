---
name: mermaid
description: Author or repair Mermaid diagrams once Mermaid is selected or explicitly requested, including flowcharts, sequences, state diagrams and syntax or layout failures. Use walkthrough to choose the representation for an explanation; this skill handles the chosen diagram, not general visualization selection.
---

# Mermaid

Draw the intended system clearly within the destination's limits. Do not change relationships to make the diagram easier to draw.

## Author or repair

1. Establish the question, source-grounded behavior and destination. For a failure, inspect the actual block and diagnostics before blaming syntax, unsupported features or width.
2. Read the relevant reference before authoring or repairing that type:
   - [Flowcharts](references/flowcharts.md): components, connections, workflows and decisions.
   - [Sequences](references/sequences.md): ordered exchanges between participants, including conditional outcomes.
   - [States](references/states.md): lifecycle states and labeled transitions, not software-version comparisons.
   These are starting points, not required types. For another type, check its syntax and destination support; do not invent support. Reference examples are hypothetical.
3. Write one focused diagram with stable IDs, meaningful labels and explicit branch conditions.
4. Check declarations, arrows, labels and balanced blocks. Preserve alternatives and effects; parsing alone does not establish correct meaning.
5. Return the diagram beside the explanation, or source alone when requested. Do not create a file, export an image or publish without the active workflow calling for it.

## Fit the destination

Follow the actual renderer's guidance, not standard syntax alone. Different views or clients of one agent may use different engines; features, diagnostics, width limits and workarounds do not transfer automatically. Check support for rich labels, entities, styling, directives and browser layout settings.

Keep branch conditions in the diagram and long explanations in nearby prose. Prefer vertical flow unless horizontal breadth helps. Use only the participants a sequence needs. Split dense diagrams at meaningful boundaries, preserving order and cross-boundary connections.

Fit depends on rendered layout, not source-line length. Use actual content-width diagnostics when available; do not invent pane dimensions or substitute shell columns. Numeric width targets are heuristics, not guarantees.

Use fenced `mermaid` blocks and the destination's placement rules. Routine render checks are not required. For an actual failure, use the existing target renderer when available and authorized—not a newly installed engine as compatibility proof. Preserve readable source and a text explanation when rendering fails or is unsupported. Never suppress warnings or relationships for prettier art. Claim visual verification only after observing the completed display, not settings or transient art.

## Adoption

Copy this whole directory, including `references/`, into the harness's skill location. This is authoring guidance, not a renderer or dependency installer. [Walkthrough](../walkthrough/SKILL.md) remains the companion for selecting and explaining a view; keep that sibling when adopting the pair.

Reference structure informed by [Softaworks](https://github.com/softaworks/agent-toolkit/blob/025dcd003b457880d4b541ad5c8b8d29bbb2e6a9/skills/mermaid-diagrams/SKILL.md) and [WH-2099](https://github.com/WH-2099/mermaid-skill/tree/982d9035231312c527197501a882cf6c8f4394cc). These are supporting sources, not a compatibility contract or instruction to install either package.
