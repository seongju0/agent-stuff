---
name: walkthrough
description: Explain how something works or will change (behavior, architecture, plans and designs) with a clear mental model, concrete examples and useful visuals. Use for substantive explanations, including requests to illustrate, show how something works or visualize information, and PR, issue or document bodies, even without naming this skill. Apply alongside the relevant specialist skill.
---

# Walkthrough

Make the topic easy to understand, not merely shorter or more decorated. Use this method for substantive explanations and authored writing; routine replies can stay brief.

When explaining a PR or its changes, also read [PR walkthroughs](references/pr-walkthrough.md). Evaluation requests retain the review skill's rubric; explaining a change is not a completed review.

## Approach

- Start with the central idea and a concrete user situation. Explain purpose and behavior before implementation names. Name who does what; clarify vague references and abstract noun stacks, but preserve exact domain/API terms and define unfamiliar ones.
- Answer the current question. A follow-up usually needs the missing distinction or new information, not another complete overview. Match requested depth; omit incidental plumbing, file inventories and repeated summaries.
- When multiple parts interact, follow one representative action from entry to outcome. Connect the important callers, decisions, state changes, effects and failure boundaries. Use code names where they help navigation; a localized change may need only a sentence.
- Ground explanations in the conversation and relevant sources. Distinguish implemented behavior, proposed changes and unverified concerns. Never invent actors, causes or mechanisms for specificity; passive voice is fine when the actor is unknown. Keep consequential constraints and uncertainty beside the step they affect. Explain a risk’s practical trigger and consequence before promoting it as a reason for more work.
- Give each block one reader question. Use lists for independent rules, tables for comparisons and flows for sequences. Replace generic praise with behavior, conditions or limits; cut empty framing and repeated explanations, not useful safety pointers in required sections. State non-goals where scope could be misunderstood. Edit for meaning, not word or punctuation blacklists.

For example (hypothetical facts, not product claims):
- “Upload failure retry execution is performed by the worker” → “The worker retries failed uploads.”
- “Jobs might potentially fail for unconfirmed reasons” → “Jobs may fail; the cause is unknown”—not an invented timeout.
- Keep “Do not publish without approval”; “Publish after review” changes the gate.

## Illustrations

Use visuals proactively when they make the relationship easier to follow; do not wait for an explicit request. Choose the smallest useful view and put it beside the explanation. This skill guides view selection for natural illustration requests; an available rendering tool draws the chosen view, without requiring a separate visualization skill or a visual every time.

For processes, decisions and interacting rules, prefer a compact illustration as the main explanation when it makes the logic easier to follow. Let it carry the mechanics; use brief prose for purpose and important limits rather than retelling the view. Use prose alone when clearer.

| Reader's question | View and what to supply | Presentation |
|---|---|---|
| What talks to what? | System map: components, connections, boundaries | Mermaid flowchart or a small tree |
| How does this happen? | Workflow: steps, branches, responsible parties | Numbered steps for a linear path; Mermaid flowchart/state diagram when connections matter |
| Who calls whom, and when? | Sequence: participants, ordered messages, conditions | Mermaid sequence diagram |
| What behavior changes? | Before/after: old/new behavior, unchanged responsibilities, important differences | Labeled text, focused diff or an available change card |
| Which option fits? | Comparison: options, criteria, evidence, trade-offs, rule precedence | Markdown comparison/decision table; an available comparison card when richer layout helps |
| What does this changeset affect? | Change impact: changed parts, affected behavior, tests, risks | Available change card when a real before/after fits; otherwise structured prose or a table |
| What is the pattern in these numbers? | Trend: supplied series/order, units, labels, meaningful bounds | Labeled exact values; available bars/sparkline when shape matters |

Prose, bullets and short lists remain defaults for simple questions. Concrete input/output or code can show exact rules, including whether order or membership changes. Use labeled screenshots/recordings for appearance or interaction, and task lists/counts/status callouts for actions and progress.

For architecture maps, lifecycle/state models or before/after structural changes, read [System views](references/system-views.md) before drafting. It covers meaningful connections, state transitions and version comparisons independently of the drawing notation.

Preserve these distinctions when choosing and explaining a view:
- A connected caller path is not merely an API capability; a new owner does not prove callers use it. Distinguish changed and unchanged responsibilities.
- Partial failure does not mean nothing happened. Explain what remains and how retries handle it; do not imply rollback, automatic repair or exactly-once behavior without source evidence.
- State what recorded statuses/times prove and do not prove: completed processing need not mean recipient delivery. Use state tables for meanings, diagrams for transitions, and keep independent rules beside them.
- For time boundaries, show equality explicitly and verify timezone, precision and inclusion rules. A short timeline with concrete values can make an exact cutoff clearer than a diagram.

This index is a starting point, not an exhaustive menu or required format. Adapt, combine, or invent a simpler view for the information at hand. When a diagram explains the general rule, a small worked example can show its consequences; include both only when they answer different reader questions. Do not force a visual, diagram type, number of sections or reply template.

An available renderer presents supplied claims; it does not verify them or perform the actions shown. Keep an independently useful prose takeaway beside tool-rendered visuals, since copying the assistant's answer may omit tool cards. In authored documents or without that renderer, use readable prose, tables or supported diagrams—not tool JSON.

Keep labels short, connections source-grounded and visuals readable at the destination’s width; split dense views rather than shrinking them. Prose explains purpose and limits; the visual carries connections.

Once Mermaid is selected, read the [Mermaid authoring skill](../mermaid/SKILL.md) for syntax, focused type references and destination-aware layout. This skill retains representation selection; the companion handles the chosen diagram.

Use fenced Mermaid where the destination supports it; do not require a rendering check before each diagram. For a known unsupported destination or an actual rendering failure, provide readable text; honor requests for Mermaid source. Do not claim visual verification you did not perform or add a routine disclaimer.

## Output

Explain directly in the current chat unless the request or active workflow names another destination; do not create a file or open another view merely to present it. Specialist skills retain audience, required format and publication permissions. Preserve machine-readable contracts and keep terminal-only markers out of authored outputs.

Lead with the useful answer, result, blocker or decision. Include the proof and remaining limits that matter, not a tool-call diary or exhaustive inventory. Before sending, check that editing preserved every material contract and limit, including negation, uncertainty, bounds, attribution and permission gates. Concise means low reading effort, not minimum words.
