# Architecture, lifecycle and change views

These views answer different questions: architecture shows relationships, a lifecycle shows possible states and transitions, and a change view compares versions of a system. Choose the question before the notation. Examples below are hypothetical, not facts to import into a user's system.

## Architecture: what connects, and why?

- Pick the scope and level of detail: systems, services, components or deployment units. Keep each view coherent; zoom into a component separately rather than mixing its functions with unrelated systems.
- Give nodes meaningful responsibilities. Show ownership, process or trust boundaries when they explain the behavior or failure path, not merely to decorate a hierarchy.
- Give connections a precise meaning. Label ambiguous edges with verbs such as **calls**, **publishes jobs**, **reads**, **writes** or **imports**. Define the direction consistently: a call points toward its target; data can flow back the other way.
- Distinguish runtime interaction from code dependency and deployment placement. If a view must mix relationship kinds, label them explicitly; proximity, arrow style or color alone is insufficient.
- Trace the actual connection through its producer and consumer. An available endpoint or new component is not evidence that a caller uses it. Omit unsupported edges or identify uncertainty rather than drawing an expected architecture as implemented.
- Architecture does not establish chronological order, successful delivery or atomicity. Use a sequence or focused workflow when those are the question.

For example, **API → Queue: publishes jobs** says more than an unlabeled arrow. **Worker → Queue: pulls jobs** means the worker initiates retrieval, not that the queue pushes work. Either connection needs source evidence.

## Lifecycle: what can this entity become?

- Model one entity or clearly separated lifecycles. A state is a condition that persists, such as **Draft**; **validate input** is an action, not automatically a state.
- Identify the source and target states, triggering event, guard and important effect for a consequential transition. For example, **Draft → Submitted** on **submit**, only **when valid**, with the effect **save**.
- Give state names their domain meanings. A recorded **Completed** state might mean processing finished, not that a recipient received anything.
- Include failure, retry, cancellation, self-transitions and terminal states only when the actual model has them and they matter to the question. Do not invent a transition to fill a symmetrical-looking diagram.
- Clarify a partial view's boundary and important omitted behavior. A final marker ends the modeled lifecycle; it does not imply deletion or that every business process has ended.
- A readable transition table may be clearer when guards or effects are long. Keep independent flags separate rather than inventing a combined state for every possible combination.

A lifecycle is not a before/after code comparison: its states describe an entity during operation, not different versions of the software. Drawing a guard does not prove the application enforces it.

## Change: what differs, and what remains?

- Establish the comparison baseline and whether the other side is implemented, proposed or hypothetical. Do not put a proposed component into an unlabeled current-system map.
- Keep comparable scope and stable names across versions; a rename is not necessarily a new responsibility.
- Prefer two small **Before** / **After** views when an overlay would mix old and new relationships. Label the after-view **Proposed** when appropriate.
- For an overlay, identify **added**, **removed** and **unchanged** elements with explicit text or a legend, not color alone. Keep enough unchanged context to locate the change, not the whole system.
- Follow the behavior through the changed connection or transition. Explain who takes over a responsibility, what still happens at the original owner, and what the source does not establish.
- Use a table, focused diff or change card when the difference is rules, values or responsibilities rather than connectivity. Do not force a diagram or require both a card and a diagram.

When multiple views help, keep their roles distinct: architecture locates the components, a sequence shows one interaction, a lifecycle shows allowed transitions, and a change view compares versions. Include only the views needed to answer the reader's questions.
