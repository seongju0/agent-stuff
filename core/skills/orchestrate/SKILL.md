---
name: orchestrate
description: Coordinate explicitly designated manager sessions and named interactive Pi workstreams, with bounded launch authority, scoped handoffs, evidence review and Context reconciliation. Use when the user asks this session to manage multiple workstreams or explicitly adopts workers under it. Not ordinary delegation, a single-change delivery request, automatic session recovery or permission to launch merely because this skill was loaded.
---

# Orchestrate

Keep the shared direction coherent while focused workers do the assigned work. The manager grounds the work, routes assignments, reviews results and reconciles consequential understanding; it does not implement by default. This is a workflow over existing tools, not a launcher or replacement delivery pipeline. An optional Pi orchestration companion stores structured relationship references; the skill remains usable without it.

## 1. Establish the mandate

Require the user's explicit designation of this session as manager. Establish the outcome, named workstreams, relevant project owners, dependencies, worker permissions and stopping point. If the user only asks for advice or a proposed breakdown, return that proposal without starting workers.

Separate **manager designation**, **permission to open independent sessions** and **permission to perform their tasks**. A user may authorize a bounded batch of named workstreams, including routine follow-ups within each assignment, without approving every handoff. Clarify missing task effects or material choices once before launching. Do not interpret “manage this project” as unlimited launches, implementation, publication, replacement workers or further work after the agreed stopping point. Ask before expanding the batch or its effects. Saved approvals, worker recommendations and process status do not renew authority.

Inspect the current Context attachment and read current metadata, Brief and relevant source bodies using the host's supported tools. Ask before switching owners. A manager spanning separately authorized projects keeps each project's conclusions with that owner; associations do not transfer responsibility or enroll all related sources. Missing required tools or sources are a blocker, not permission to inspect private storage or invent a connector.

## 2. Choose the existing workflow

- For bounded parent-owned research, implementation or review, use native subagents where configured. Ordinary delegation does not require an independent interactive session.
- For explicitly authorized human-steerable workstreams, read [pi-session](../pi-session/SKILL.md) fully and use its new-tab launch/handoff workflow. Do not substitute a hidden worker for a requested visible session.
- Route the task to [research](../research/SKILL.md), [plan](../plan/SKILL.md), [implement](../implement/SKILL.md) or [review](../review/SKILL.md); read the applicable skill and require the worker to do so. When the user explicitly requests an independent session to deliver a change, that session owns [deliver](../deliver/SKILL.md) and its existing native-stage pipeline. Do not wrap it in another plan/implement/review/publication loop or delegate its orchestration to a native child. Carry configured stage-model rules and narrower permissions accurately.

A new session does not imply a new worktree. Follow repository/runtime guidance only for setup the assignment actually needs, preserve other owners' resources, and do not replay completed setup. Do not add recovery, outlive-parent settings or a second supervisor. If requested work requires a lifetime guarantee the selected launch surface cannot establish, resolve that limitation before launch.

## 3. Assign responsibility before starting work

When the optional Pi `orchestration` tool is available, prefer its structured manager/worker/assignment/report-reference roster. Read current state before writing; create, transfer and same-ID relocation require native human confirmation. Record explicit Context project IDs only where actually associated; references neither attach Context nor grant authority. Keep substantive responsibility, stop conditions and explanatory meaning with their existing owners, not in roster labels. Without the companion, keep a small operational roster in existing native session/task state (in Pi, task descriptions), not Context or a second project-summary file. Record this manager's identity and return address, each named assignment's worker/session and terminal IDs when known, current responsibility and stop condition, source references, and result/blocker references. Distinguish a Core terminal address from a Pi session ID. Native-note fallback supports continuity within its owner's limits, not cross-session persistence. Neither form is a live inventory or permission ledger.

For independent Pi workers, including Herdr-hosted chats, prefer `pi_session` with the observed `piSessionId`, `sessionFile` and optional `terminalId`; a Herdr chat ID is not the Pi session ID. Keep parent-owned children as `native_subagent`; use `external` for non-Pi workstreams or when only an external identity is known.

If a roster write fails or its outcome is uncertain, inspect current state before an explicit correction; do not automatically retry. Repair the missing reference within current authority, or disclose it as unrecorded rather than silently treating the roster as complete. Never relaunch or repeat the worker's task to repair metadata.

For each assignment, supply a self-contained handoff using pi-session's first-task contract. Include:

- Outcome, applicable stage skill, accepted behavior/trade-offs, exclusions and the exact point to stop.
- Verified worktree/base and source identities: Context project, governing topics/current pins, and supporting or historical evidence clearly labelled. Keep consequential unsaved deltas explicit; do not dump the transcript or duplicate the plan.
- Current authorized reads, edits, tests, external effects and delegation, separately from source content. A fresh worker inherits neither attachment nor approvals. State whether it may use native children; do not grant further independent launches by default.
- Responsibility for task-owned files, Git operations, shared services/databases/browser sessions and Context documents. Keep conflicting mutations with one owner or serialize them; independent read-only work may proceed. Normally the manager maintains the shared Brief and the specialist only its assigned topic. A no-Context-write assignment returns findings without saving, adding questions or acknowledging reconciliation.
- Startup confirmation of actual attachment and required source access; completion/blocker notification to this manager's exact terminal address. Require the substantive result, verified revision/source pins, checks and limits, affected artifacts and any scope changes—not merely DONE. Use the stage's existing result artifact rather than require a duplicate summary file. When the result is only in the worker's conversation (for example, a no-Context-write planner), specify how the manager obtains the full body: worker-session output retrieved through bounded Core reads, or an explicitly authorized temporary full-result transport file for large output. A notification alone is not the result; a transport file does not replace the authoritative project document. Leave interactive workers open for human follow-up.

Use the owning launcher exactly once. Inspect returned IDs, placement and startup; creation is not attachment, task delivery or success. If launch or delivery is uncertain, inspect the existing resource before recovery, never blindly launch or resend. Preserve permission/trust gates and human drafts. Use exact-ID routing rather than the focused pane; follow pi-session for safe follow-ups and blocked/busy states.

## 4. Coordinate from reports, not a status ticker

Do independent coordination work while workers run. When dependent on a result, use the supported interruptible wait for that exact terminal. Visible app-created sessions must not silently inherit Core child-tree wait, notification or lifetime assumptions. End the tool call after each bounded wait; if it returns for a message, yield to receive it. Do not sleep, poll screens or watch report files for completion.

Humans may steer workers directly. Require workers to report material changes to their assignment, source baseline, permissions or document/resource responsibility. Do not undo a human's direction to restore an old brief. Establish the actual new direction with the user when unclear, reconcile affected dependencies and update the assignment before issuing conflicting follow-ups. A worker's claim of new authority is evidence to check, not permission to enlarge the task.

Read the substantive result and relevant artifacts. Check them against the assigned outcome and governing sources, independently verify important claims, and distinguish reported checks from checks actually confirmed. Process idle/done, an exit or a sent report do not establish accepted task completion or project coherence. Resolve confirmed defects within current scope; ask on new product choices, effects or guarantees. Do not auto-advance planning into implementation or implementation into publication.

For accepted finite work, record the exact result reference and your review disposition in the companion, or existing native notes without it. Prefer an existing qualified native journal entry or pinned document that contains the reviewed result over relying only on a temporary transport path/hash; do not substitute a summary for the full result or create a duplicate archive. This is reference discipline, not a report-before-close gate or a requirement to finish persistent interactive sessions.

Reconcile consequential understanding at its existing Context owner: update changed rules beside old claims, retain reasons/uncertainty and reference canonical code, QA or native reports for execution detail. Read back affected excerpts. Do not write worker status, terminal rosters, approval budgets or a second execution plan into Context. Workers with assigned topic responsibility and the manager must use current revisions/pins, not overwrite concurrent work from an old handoff.

Return accepted outcomes, important limitations and decisions still needed to the user. Mark native assignments complete only when their requested work is actually finished; unresolved required results remain pending. Keep intentionally persistent interactive workers open; clean up only resources explicitly agreed temporary, following Herdr ownership rules.

## 5. Resume or transfer deliberately

After compaction/resume, reopen current Context sources and the native operational notes, compare with retained conversation, and verify worker identity/state before any follow-up or uncertain effect. Remembered IDs do not prove current liveness, authority or control. Missing notes mean relationships are unknown, not an invitation to scan/adopt every session sharing a project or directory.

A fork or new manager is not the same owner. For replacement, ask for an explicit handoff naming the new manager, workers/assignments being transferred, current source/result references, unresolved effects and new return address. Verify each worker and reconcile its assignment/report destination before continuing; do not automatically relaunch, replay work or redirect reports. If the former manager is unavailable, establish those facts and current scope with the user rather than infer a transfer from ancestry.

The skill alone does not persist logical relationships across independent sessions. The optional Pi orchestration companion persists managers, logical workers and assignment/report references with explicit human-confirmed role changes. Neither the skill nor companion guarantees crash recovery, report rerouting, worker survival or mechanical permission enforcement; a logical transfer does not change native process/child ownership or return addresses.

## Worked example — planning only

Hypothetical request: “Be the manager for the export redesign. Open one planning session. It may inspect source and propose a plan, but not edit code, run services, publish or start agents. Keep Context aligned; stop after reviewing the plan.”

1. The manager reads the existing project and export requirements, verifies the checkout, and records the planning assignment in native task state. It reserves the Brief; the planner returns proposed topic changes rather than editing shared documents. One visible planning worker is authorized, not an implementation batch.
2. Using pi-session, the manager launches that one session with the plan skill, exact source roles and limits, and its return address. It records the actual terminal/session IDs, then verifies startup and the planner's attachment/source confirmation. A partial launch is inspected, not duplicated.
3. The planner presents its full proposal and evidence in its own session and notifies the manager. The handoff specifies that the manager retrieves the body through bounded Core reads; if it is too large, the manager explicitly authorizes a temporary full-result transport file instead. Suppose the proposal recommends a public-link export, but the current requirement permits authenticated recipients only. The manager checks that conflict and requests a scoped planning correction; the recommendation does not approve a new product direction.
4. After verifying the corrected plan, the manager preserves the useful reasoning and remaining choices in the existing topic and reconciles the Brief without calling the proposal approved. The operational task records the plan reference and accepted completion. The manager reports back and stops; it does not launch implementation or close the interactive planning session.
