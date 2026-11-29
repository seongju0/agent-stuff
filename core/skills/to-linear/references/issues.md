# Issues: make the intended build concrete

A ticket should let a human or agent understand its slice without the planning conversation. Shared Linear context explains the whole project; the ticket explains enough locally to make its own behavior and boundaries clear.

## Find the right boundary

Split when parts have different blockers or owners, can close independently, deploy/roll back separately, or occur at different delivery points. Do not split just because frontend and backend files differ. Prefer clear sibling tickets over an umbrella plus duplicate children unless the umbrella owns a real outcome. An agreed multi-PR ticket can remain one issue; explain its meaningful capabilities rather than presenting PR count as product scope.

When splitting existing work:
1. Follow requested placement; otherwise keep the immediate independently deliverable outcome on the existing issue where practical.
2. Move the selected slice to its owner without duplicated deliverables. Leave other work in place until authorized.
3. Reconcile titles, descriptions, blockers, related links and milestone placement together.
4. Check each ticket is understandable on its own, with shared context available in Linear.

## Flexible reading order

Use these reader questions, not a mandatory set of headings:

```markdown
[Project walkthrough](<shared Linear document URL>)

## Goal
<One outcome and why it matters, in one or two sentences.>

## What we're building
<Concrete capabilities, logic or a flow showing what this ticket changes.>

## Deliverables
- [ ] <One independently verifiable result>
- [ ] <One independently verifiable result>

## Boundaries
<Likely scope misunderstandings, important unchanged behavior and adjacent owners.>

## Done means
<Observable completion and focused verification.>
```

Omit the walkthrough link for standalone issues or projects without a separate shared document; do not create one just to fill the template. Omit sections that add no information; add open decisions or rollout notes only when needed. A small fix may need only a before/after explanation and acceptance checks. Do not repeat each deliverable in the goal, diagram and completion section.

### Title and goal

Name the outcome, not the project, phase or activity. Prefer a concrete verb and noun; make siblings distinguishable in a list. Avoid vague titles like “Handle changes” or “Phase 2.” State one outcome in the goal, not an inventory of steps. Independently shippable outcomes joined by “and” may need separate tickets.

### What we're building

Explain the intended implementation at a behavioral and architectural level, without turning the ticket into a file-by-file plan:

- Name the entry/input and the actor or component that owns the work.
- Show the meaningful decisions, state changes and outputs—not just boxes named “service,” “processor” and “handler.”
- Identify what is new, reused or unchanged, and where this ticket hands off to another owner.
- Keep important failure, retry, authorization and compatibility rules beside the behavior they constrain. Link to shared Linear detail when helpful, but keep the local scope understandable.
- Expose the main capabilities/integrations so a human can see the breadth of work. Do not invent estimates, classes, exact APIs or product decisions to make the explanation look concrete. Label unsettled choices honestly.

Choose the smallest useful representation: bullets for independent capabilities, a decision table for conditions, a flow for ordered decisions, or Mermaid for interacting actors/states. A richer diagram is useful only if it explains more; keep it legible in Linear's narrow pane. Use a capability list/table alongside a diagram only when it answers a different question.

**Weak:** “Reader → planner → canceller; handle retries safely.”

**Better, for a hypothetical appointment-pause slice:**

| Capability | Intended behavior |
| --- | --- |
| Find eligible visits | Read upcoming appointments for the included services; skip ambiguous ownership with a warning. |
| Choose the next action | At the required count, hand off to discharge; without a visit, wait; otherwise return the next cancellation cutoff. |
| Cancel one visit | Recheck eligibility, cancel that occurrence rather than the series, and distinguish success from an uncertain response or another actor's cancellation. |
| Record progress | Count each distinct visit canceled by this pause once; unrelated cancellations do not contribute. |

Boundary: these are callable services. A separate orchestration ticket owns timers, invocation and change signals. Adapt examples to actual approved behavior; examples are not requirements.

### Deliverables and completion

Use checkboxes for deliverables, one observable result per item. Put explanatory conditions in the behavior section rather than stuffing several paragraphs into each checkbox. Do not turn every implementation step or test case into a deliverable. Label `Code`, `Verify first`, `Migration` or `Operational` only when the distinction prevents confusion.

“Done means” explains when this slice can close and the focused proof needed, not a long test matrix. Include consequential compatibility expectations. A merged PR may establish code completion, not runtime acceptance or permission to enable a flag. Keep stretch goals explicitly optional, never hidden closure prerequisites.

### Boundaries and open decisions

Name adjacent work a reader might assume is included, ideally with its owner issue. State important existing behavior that must remain unchanged. Distinguish deferred from permanently excluded work; do not revoke earlier approvals by implication. Surface choices that block implementation rather than silently picking a design.

## Relations and lifecycle

- A hard blocker means the whole ticket cannot proceed or complete without the dependency. If only a later capability depends on it, explain that beside the capability or split the ticket; do not block independent work needlessly.
- Use related links for useful context that does not block delivery. Remove stale relations when the authorized scope moves or is canceled; keep milestone sequence consistent with the real dependency graph.
- Preserve lifecycle/history semantics. A canceled issue should briefly explain why and link surviving work to its owner.
- Do not create observe-only or speculative placeholders. Put required launch measurement on the launch ticket; future work needs a concrete outcome. Preserve explicitly requested deferred integration work with its decision boundary visible.
- When one direction supersedes another, explain the selected direction and close/unlink obsolete work only with authority.
