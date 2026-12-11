---
name: agy-review
description: Obtain an independent Antigravity (AGY) review or second opinion, using a Pi-owned ACP conversation by default in Pi. Use the interactive Herdr route outside Pi or when a visible reviewer or separate tab is explicitly requested. Not for ordinary in-process reviews or generic delegation.
---

# AGY review

Give AGY a self-contained review assignment, then read and assess its findings. An explicit AGY review request authorizes this workflow; authoring or installing the skill does not. It does not replace native subagents for ordinary delegation or authorize source fixes, publication or broader data access.

## Establish the target and handoff

1. Verify the absolute repository/worktree, Git status, branch and HEAD. For committed work, resolve the intended base/head range even when the worktree is clean. For uncommitted work, identify staged, unstaged and relevant untracked files separately. Include the PR or document/version target when applicable. Ask about ambiguity; do not create a worktree or fetch without applicable authority.
2. Inspect Context attachment through supported tools. Use an attached project only if it owns this work. Resolve an explicitly supplied project/issue; if unattached, search recognizable goals and inspect a clear match. Ask on ambiguous ownership or before switching an unrelated attachment. No applicable project is valid; do not create tracking merely for review.
3. Prepare the purpose, verified target/revision, settled behavior/exclusions, relevant caller-to-consumer flow and reported checks with their limits. Provide required skill/source read targets and their governing versus supporting roles. Supply complete relevant pinned material in the assignment or accessible specified files, not bare references the reviewer cannot read. Keep credentials, PHI and unrelated history out; no transcript dump or competing project summary.
4. State current permissions separately from saved evidence: source inspection, permitted Context attachment/reads and review reporting. Source fixes, tests/runtime/DB work, browsers, agents, other external writes, commits/push, PR comments, merge/deploy, flags and production access are not enabled by default. Name any separately authorized checks and prerequisites. Tool availability and saved sign-off are not authority.

Ask for severity-ranked actionable findings with file:line and a supported failure; separate questions, test review and exact scope/limits. No findings is valid. Require the applicable review/shared engineering guidance and live target verification, not plan-conformity review alone. Target drift or missing/conflicting required sources must be reported, not silently accepted.

## Choose the route

**In Pi, use `agy_review` by default.** Do not load Herdr guidance or launch a terminal first. If the tool is unavailable or startup fails, report the prerequisite/blocker; never automatically fall back to a tab, repair authentication or replay the review.

Outside Pi, or for an explicitly requested visible interactive reviewer/separate tab, read [Interactive session](references/interactive-session.md) and follow that route. It owns Herdr placement, quoted launch arguments, report-file collection and retention. Do not run both routes for one assignment without a separate request.

## Pi-owned review

Use `spawn` with `name`, absolute `cwd`, exact `target`, self-contained `assignment`, current `permissions` and `context`. Neon High is the default. Pass an override only when requested and advertised as a supported family-plus-thinking ID; family-only/orchestrator IDs are currently unsupported, not silently substituted. Dialog-capable clients, including Herdr Chat/Pi RPC, are supported; headless callers are blocked. One managed conversation exists at a time, including idle: stop it before spawning another.

Choose Context grounding explicitly:

| Mode | Use |
| --- | --- |
| `both` | Normally choose for associated work: owning `projectId` plus pinned `sources`. |
| `live` | Owning `projectId`, with optional source targets; reviewer reads current Context independently. |
| `pinned` | Explicit source-only review: nonempty `sources` and complete accessible material; no `projectId` or claimed attachment. |
| `none` | No associated Context owner or supplied Context sources; omit both fields. |

References identify the source, version and usable read target. Pi's attachment, tools and permissions are not inherited. For live/both, the extension first sends a read-only native-tool initialization turn: declared dispatcher/schema inspection only, no Context operations or project/document/assignment reads. A missing first-turn dispatcher is permitted; the turn's completion is not readiness. A separate setup turn discovers the native MCP path, calls status, attaches only if unattached and requires completed native status confirming the supplied project before the substantive assignment. Failed/refused initialization or an observed Context operation during it blocks setup/review.

The bootstrap bound is one initialization + one setup + at most one qualified missing-publication/uncertain-attach recovery, within one 120-second active budget paused for human permission waits. Callers must not add a manual warmup or resend. None/pinned skip initialization/setup; idle `send` reuses the conversation. Full required source reads belong in the review turn. The native hook owns session identity: never supply or copy `_session_id`. Missing live access cannot silently become pinned-only review.

Acceptance means background work started, not tools ready or review complete. Continue independent work. If the next step depends on the result, end with a brief pending update; a terminal report arrives as a parent follow-up. Do not poll `status` or watch artifacts for completion. `status` is for explicit inspection/recovery, not waiting.

After settlement, `send` reuses the idle conversation but requires fresh `target`, `assignment` and `permissions`; it cannot change the working directory, model or Context configuration. Do not resend after an uncertain result without inspecting it. `stop` cancels/closes the owned process and retains partial evidence; it is not rollback or automatic restart.

Pi launches AGY with `--dangerously-skip-permissions` by default. This bypasses native tool approval prompts broadly, not just Context reads; a read-only assignment is **not a sandbox**. Keep actions within the separately stated permissions even when tools execute without asking. Any permission request AGY still sends is relayed to the user, including explicit persistent choices; Pi does not manufacture approval. Aborting the parent turn after acceptance leaves the reviewer running; explicit stop, owner replacement/tree navigation or session shutdown closes it. An idle conversation is retained for follow-up, not resumed across restart.

## Assess the result

Read the full private report path from the terminal follow-up, not only its bounded excerpt. Distinguish completed review, incomplete/refused/cancelled work and startup failure; all may produce saved diagnostics. Queued or observed delivery is not parent acceptance. Assess findings against the target/source and distinguish AGY-reported checks from checks actually run by the parent. Report meaningful findings, reviewed scope/limits and the full report path; do not claim completion from acceptance, a ready marker or an idle screen.
