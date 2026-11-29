---
name: to-linear
description: Turn fleshed-out plans into human-readable Linear projects, attached documents, milestones and scoped issues; create, rewrite, split, review or update those views and keep them aligned as decisions evolve. Use for plan-to-ticket breakdowns, project one-pagers, issue clarity, dependencies and tracker updates. Not for implementing the plan or changing product direction without approval.
---

# To Linear

Translate implementation understanding into work people can grasp and pick up. Linear is the human-facing view for the requester as well as collaborators—not an index into an agent's private planning context.

## Audience and ownership

| View | Job |
| --- | --- |
| Detailed agent plan (for example, a Context design) | Implementation and coordination: detailed contracts, logic, architecture, rationale, constraints, unresolved choices and verification strategy |
| Linear project | Landing page: goal, intended outcome, boundaries and links to the shared walkthrough and delivery work |
| Attached Linear document | Synthesized one-pager: behavior, architecture, important rules, delivery slices and open decisions |
| Linear issue | One bounded outcome: concrete intended build, owned capabilities, dependencies and observable completion |

Keep shared decisions consistent, not wording or detail levels identical. Do not reduce the detailed plan to the Linear summary or copy the full plan into Linear.

**Linear must stand on its own.** Never write local file paths, Context IDs/read commands, or instructions such as “see the local plan” or “details in Context” into Linear. Do not refer to an inaccessible plan even as the authority for an unexplained rule. Synthesize the needed context into shared content. Links between Linear issues, projects and documents should carry readers through the work; add other references only when accessible to the intended audience. Private planning context may link outward to Linear and retain the mapping privately.

## Workflow

**Draft, plan or review means no Linear mutation.** A later instruction such as `apply` authorizes the agreed write set. A direct request to create or update authorizes that work without another approval round unless a material scope decision is unresolved. Writing tickets does not authorize implementing or releasing them.

1. **Read the sources and current state.** For plan conversion, read the detailed plan and its decision/approval context; distinguish selected intent, proposals and verified implementation. For existing work, read full descriptions, relevant metadata, relations, directly affected tickets and attached documents. Inspect nearby conventions for new work. Check linked PR status when completion claims depend on it. Do not assume a list response contains full descriptions.
2. **Choose the views and boundaries.** Reuse existing projects/documents/issues where they own the work. Do not create every object by default. Map delivery slices to outcomes, owners and actual dependencies—not files or arbitrary phases. Leave implementation-critical choices open if not settled.
3. **Read the relevant guidance before drafting.** Apply sibling [Walkthrough](../walkthrough/SKILL.md) for explanation and illustrations, plus these references as needed:
   - Creating, rewriting, splitting or reviewing issues: [Issues](references/issues.md).
   - Creating or changing project overviews, milestones or sequencing: [Projects and milestones](references/projects-and-milestones.md).
   - Creating or updating an attached walkthrough or other shared document: [Documents](references/documents.md).
   - Converting a plan into several views, or reconciling any later decision/scope change: [Keeping aligned](references/keeping-aligned.md).
4. **Check the human reading path.** From the project, can the requester grasp the flow and architecture? From one ticket, can a new reader tell what will be built, how it behaves, how substantial it is and what belongs elsewhere? Resolve dense prose with structure, not by deleting consequential rules. Remove repetition, private-plan references and unsupported implementation promises.
5. **Present or apply only the requested change.** Draft-only work stops at the proposal. For authorized writes, use available Linear tools; if unavailable, report the prerequisite rather than inventing another provider.
   - Preserve assignee, priority, estimate, cycle, project, milestone, labels, attachments, status and unrelated relations unless requested changes require otherwise. A status-only or metadata-only request does not authorize a description rewrite.
   - Prefer targeted description patches for small edits; replace the body for an authorized rewrite. Read tool field semantics: some relation/label operations append, others replace.
   - Update affected descriptions and relations together when moving scope would leave contradictions. Expose partial failures; inspect uncertain effects before retrying, especially creates.
   - Never mark work complete from assumption. Check `[x]` only against verified completion; an open PR is not completed work.
6. **Refetch every changed object.** Verify intended content, parent/project placement, metadata, completion claims and relations. Confirm canceled/superseded scope no longer blocks active delivery when its removal was authorized. Saved text is not visual verification; inspect rendering when available without claiming an inspection not performed.

## Result

Return the proposal or changed Linear links, important unresolved decisions and any alignment or fields still pending. Distinguish draft, published planning, implemented work and release permission. Keep private source mappings and detailed reconciliation notes in the owning project context, not in human-facing Linear prose.
