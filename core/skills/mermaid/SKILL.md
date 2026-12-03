---
name: mermaid
description: Author or repair Mermaid diagrams once Mermaid is selected or explicitly requested, including flowcharts, sequences, state diagrams and syntax or layout failures. Use walkthrough to choose the representation for an explanation; this skill handles the chosen diagram, not general visualization selection.
---

# Mermaid

Produce readable Mermaid that preserves the intended relationships and works within the destination's capabilities. Do not change the system being described to make a diagram easier to draw.

## Author or repair

1. Establish the question, source-grounded behavior and destination. For a failure, inspect the actual block and available diagnostics before attributing it to syntax, unsupported features or width. Saved settings and transient art do not prove the final display.
2. Read the relevant reference before authoring or repairing that type:
   - [Flowcharts](references/flowcharts.md): components, connections, workflows and decisions.
   - [Sequences](references/sequences.md): ordered exchanges between participants, including conditional outcomes.
   - [States](references/states.md): lifecycle states and labeled transitions, not software-version comparisons.
   These are starting types, not an instruction to convert every diagram to them. For another type, consult its syntax and destination support; retain requested source rather than inventing support.
3. Write one focused diagram. Use stable short identifiers, meaningful labels and explicit branch conditions. The examples in the references are hypothetical, not claims about the user's system.
4. Check syntax and meaning: declarations, arrows, labels, balanced blocks, preserved alternatives and effects. Compare with the source behavior, not merely whether the diagram parses.
5. Return the diagram beside the explanation, or source alone when requested. Do not create a file, export an image or publish without the active workflow calling for it.

## Fit the destination

Read the destination's supplied capability guidance. Standard Mermaid syntax is not a guarantee that a terminal or embedded renderer supports it. Do not assume HTML breaks, entities, Markdown labels, themes, directives or browser layout settings will work everywhere.

Keep labels short; put detailed qualifications in nearby prose without removing conditions from the diagram. Prefer a vertical flow when horizontal breadth adds no meaning. For sequences, focus each scenario on the participants needed to answer its question. Split dense diagrams along clear scenario or responsibility boundaries while preserving order and cross-boundary connections.

Rendered width depends on layout, not source-line length. Use an actual available-width diagnostic when supplied; otherwise stay compact without inventing the pane width or treating shell columns as the destination's content width. A numeric width target is a heuristic, not a promise of fit.

Use a fenced `mermaid` block where supported and follow the destination's placement rules. Do not require a render check before every diagram. For an actual failure, use an existing target renderer when available and authorized; do not install another engine as a supposed compatibility check. Preserve readable source and provide a text explanation when rendering is unsupported or fails, honoring source-only requests. Never hide warnings or remove relationships just to obtain rendered art, and do not claim visual verification without observing it.

## Adoption

Copy this whole directory, including `references/`, into the harness's skill location. This is authoring guidance, not a renderer or dependency installer. [Walkthrough](../walkthrough/SKILL.md) remains the companion for selecting and explaining a view; keep that sibling when adopting the pair.

Reference structure informed by [Softaworks](https://github.com/softaworks/agent-toolkit/blob/025dcd003b457880d4b541ad5c8b8d29bbb2e6a9/skills/mermaid-diagrams/SKILL.md) and [WH-2099](https://github.com/WH-2099/mermaid-skill/tree/982d9035231312c527197501a882cf6c8f4394cc). These are supporting sources, not a compatibility contract or instruction to install either package.
