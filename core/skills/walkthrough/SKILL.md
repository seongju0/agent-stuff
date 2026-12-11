---
name: walkthrough
description: Explain how something works or will change (behavior, architecture, plans and designs) with a clear mental model, concrete examples and useful visuals. Use for substantive explanations, including requests to illustrate, show how something works or visualize information, and PR, issue or document bodies, even without naming this skill. Apply alongside the relevant specialist skill.
---

# Walkthrough

Make the topic easy to understand. Use this for substantive explanations and authored writing; keep routine replies brief.

For PR explanations, also read [PR walkthroughs](references/pr-walkthrough.md). Evaluation still follows the review skill; an explanation is not a completed review.

## Approach

- Lead with the central idea in a concrete user situation. Explain purpose and behavior before implementation names. Name who does what; preserve exact domain/API terms and define unfamiliar ones.
- Match scope and depth to the reader's question. For an unfamiliar or complex topic, establish the relevant whole before dissecting parts: its purpose, boundaries and main relationships. Use a small map in prose or a visual—not an exhaustive inventory. Focused questions and follow-ups may need no new overview.
- Let the reader's purpose choose the lens and level of detail: user behavior, responsibilities, data, physical structure or another useful view. Different lenses reveal different parts of the same whole; do not mistake one view for the whole or mix levels without explaining the connection.
- Zoom into parts that matter to the question or decision. Keep their place and relationships visible, and reconnect the detail to what it explains or changes in the whole. For behavior, follow one representative action from entry to outcome: callers, decisions, state changes, effects and failure boundaries. Use code names when they help navigation; a local change may need only a sentence.
- Ground claims in the conversation and sources. Separate implemented, proposed and unverified behavior. Never invent actors or causes; leave them unknown when necessary. Put constraints and uncertainty beside the affected step. Explain a risk's trigger and consequence before using it to justify more work.
- Give each block one reader question. Use lists for independent rules, tables for comparisons and flows for sequences. Replace vague praise with concrete behavior and limits. Cut repetition, not safety conditions or needed non-goals. Edit meaning, not a word blacklist.

For example (hypothetical facts, not product claims):
- “Upload failure retry execution is performed by the worker” → “The worker retries failed uploads.”
- “Jobs might potentially fail for unconfirmed reasons” → “Jobs may fail; the cause is unknown”—not an invented timeout.
- Keep “Do not publish without approval”; “Publish after review” changes the gate.

## Illustrations

Choose the smallest view that clarifies the explanation; do not wait to be asked. For processes, decisions and interacting rules, a compact illustration can carry the mechanics, with prose for purpose and limits—not a duplicate narration. Use prose alone when clearer. This skill selects the view; the renderer draws it.

| Reader's question | View and what to supply | Presentation |
|---|---|---|
| What talks to what? | System map: components, connections, boundaries | Mermaid flowchart or a small tree |
| How does this happen? | Workflow: steps, branches, responsible parties | Numbered steps for a linear path; Mermaid flowchart/state diagram when connections matter |
| Who calls whom, and when? | Sequence: participants, ordered messages, conditions | Mermaid sequence diagram |
| What behavior changes? | Before/after: old/new behavior, unchanged responsibilities, important differences | Labeled text, focused diff or an available change card |
| Which option fits? | Comparison: options, criteria, evidence, trade-offs, rule precedence | Markdown comparison/decision table; an available comparison card when richer layout helps |
| What does this changeset affect? | Change impact: changed parts, affected behavior, tests, risks | Available change card when a real before/after fits; otherwise structured prose or a table |
| What is the pattern in these numbers? | Trend: supplied series/order, units, labels, meaningful bounds | Labeled exact values; available bars/sparkline when shape matters |

Default to prose or short lists for simple questions. Use concrete input/output or code for exact rules, including order and membership; labeled screenshots/recordings for appearance or interaction; task lists and known counts for progress.

Before drawing architecture, lifecycles or structural before/after views, read [System views](references/system-views.md) for their meaning, independent of notation.

Preserve these distinctions when choosing and explaining a view:
- API capability is not a connected caller path; a new owner does not prove callers use it. Distinguish changed and unchanged responsibilities.
- Partial failure can leave effects. Explain what remains and how retries handle it; do not imply rollback, automatic repair or exactly-once behavior without evidence.
- Separate status from its implications: completed processing need not mean delivery. Use tables for state meanings and diagrams for transitions; keep independent rules beside them.
- Show equality at time boundaries; verify timezone, precision and inclusion rules. A concrete timeline may explain a cutoff better than a diagram.

Adapt these forms; do not force a visual or reply template. Pair a diagram with a worked example only when they answer different questions.

Use an available comparison, change or trend card when clearer than prose/tables; follow the tool's schema. Use Mermaid for relationships, sequences and lifecycles. Label hypothetical data and retain exact values and units.

Rendering neither verifies claims nor performs depicted actions. Keep a useful prose takeaway because copying assistant text may omit tool cards. For PRs, issues, documents or other clients, provide a self-contained prose/table/diagram equivalent—not an interactive-card dependency or tool JSON.

Keep labels short and connections source-grounded. Split dense views rather than shrinking them below readable size.

For Mermaid, read the [authoring skill](../mermaid/SKILL.md); it owns syntax and destination support. Use fences where supported, without mandatory routine render checks. On unsupported or failed rendering, provide readable text and honor source-only requests. Claim only visual checks actually observed; avoid routine disclaimers.

## Output

Answer in the current chat unless the request or workflow names another destination. Do not create files or views merely for presentation. Specialist skills retain audience, format and publication rules. Preserve machine-readable contracts; keep terminal-only markers out of authored outputs.

Lead with the answer, result, blocker or decision. Include useful proof and limits, not a tool diary. Before sending, check meaning: contracts, negation, uncertainty, bounds, attribution and permission gates. Concise means easy to read, not fewest words.
