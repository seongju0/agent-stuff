# Documents: the shared project walkthrough

An attached document synthesizes the detailed plan for humans—including the requester returning to the project later. Aim for a one-pager in reading effort, not a fixed word count. It must explain the project without requiring a private/local plan, a chat transcript or agent tooling.

## Choose and read the source

Read the detailed plan's relevant behavior, architecture, selected decisions, delivery boundaries and unresolved choices. Preserve their approval/uncertainty state. Inspect the existing shared document and its project/issue attachment before creating or replacing anything; prefer one current walkthrough over competing summaries. A requested supplemental document can have its own purpose, but should not silently become a second authoritative overview.

Synthesize information that changes the human mental model; do not publish raw research, local execution history or private material just because it appears in the source.

## Explain the whole, then the parts

Use this adaptable progression, modeled on a flow-and-delivery walkthrough. Open with a short paragraph naming the actor, problem and complete intended outcome; distinguish planned from implemented behavior. Then let readers move from experience to rules, architecture and owned work:

| Section | Reader question and useful form |
| --- | --- |
| **1. What happens** | What starts the flow, what happens next, and where does it stop or hand off? Show the main path and important branches in a compact flow. |
| **2. Business rules** | Who is included, what changes while active, and how do recovery/completion work? Group short bullets under plain-language subheads; use a decision table for conditional outcomes. Keep exclusions beside the rule they qualify. |
| **3. State/lifecycle** | What do the important states mean and what moves between them? Use a state diagram or transition table only when lifecycle behavior needs a separate view. |
| **4. How it's built** | Who receives the request, owns decisions, performs effects and coordinates timing? Show major components and integrations, distinguishing new from reused behavior. Add only a few ownership bullets. |
| **5. Data** | What records hold this feature's facts, and what is read from another owner? Use a small relationship tree and a record/responsibility table, not a field-by-field schema dump. |
| **6. Key integration or mechanism** | Which project-specific contract needs a closer look? Explain the selected mapping, timing, algorithm or external effect with a focused table/example. Name the section for the actual topic; omit it when unnecessary. |
| **7. Changes to existing behavior** | What will differ, and what must remain compatible? Use an area/change table rather than making readers infer the delta from the target design. |
| **8. Delivery** | Which issue owns each outcome, and in what order can the work land? Link issues in a compact delivery table; add a dependency graph when sequence matters. Include meaningful implementation slices when they explain effort, not a file or branch inventory. |
| **9. Still open** | What is undecided, deferred or needed before release? State the owning issue or decision boundary; distinguish optional work from prerequisites. |

These are a reading path, not nine required headings. Rename domain-specific sections, combine overlapping ones and omit views that add no insight. Keep authorization, rollout gates and important failure behavior beside the affected step. A small project needs less; a substantial one can use several complementary visuals, each answering a different question.

Keep rules that materially change behavior visible even when uncommon: authorization, data integrity, clinical/safety protections, money, identity and important partial failures cannot be lost through compression. Keep detailed algorithms, exhaustive test matrices, source inventories, rejected alternatives and execution receipts in their appropriate owners unless a particular detail is necessary for human understanding or an explicit document request.

### Writing style to preserve

- Lead with what a person or system does, then introduce the implementation name where it helps navigation.
- Use short, concrete sentences: what happens, when, to which records, and what does not happen. Avoid reassurance such as “handled safely” without the actual rule.
- Give one reader question to each block. Use bold subheads for rule groups, tables for independent facts and diagrams for relationships; don't restate every arrow in prose.
- Make completion, recovery and handoff boundaries explicit. A completed coordinator is not necessarily a successful downstream operation.
- Explain enough architecture to show the intended build and its size, without copying the agent specification. Keep the narrative stable as implementation progresses; don't accumulate investigation notes or PR receipts.

### Optional example

[Pause care — flow and delivery plan](https://linear.app/cartwheel-care/document/pause-care-flow-and-delivery-plan-12be665342ae) illustrates this structure: an opening story, behavioral flow, grouped business rules, journey transitions, architecture, data ownership, a focused integration contract, compatibility changes and linked delivery work.

This example requires access to Cartwheel's Linear workspace and may evolve. Consult it when available for structure and writing style—not as required source material, a policy authority or a template for copying its business rules. The guidance above must be sufficient without access. Reuse the explanatory pattern, not incidental length, domain-specific headings, historical research or execution details.

## Attachment and updates

Preserve a stable document identity when updating; reconcile changed claims and known companion explanations in place, not through appended corrections. Follow the keeping-aligned reference when decisions change.

For authorized publication, verify the document has the intended project or issue parent and is reachable from the project resources or issue links as intended. Don't accidentally create an unparented/private document or reparent an existing document merely to edit its text. An external shared document/link may be appropriate if requested and accessible; document creation does not authorize uploading files or changing access permissions. Refetch the body and placement after writing.
