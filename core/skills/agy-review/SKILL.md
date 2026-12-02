---
name: agy-review
description: Launch a fresh interactive Antigravity (agy) reviewer in a new Herdr pane in the caller's tab, optionally attach the associated Context project, and collect its review through hc. Use when asked to start an AGY review session or obtain an AGY second opinion; not for ordinary in-process reviews or generic delegation.
---

# AGY review session

Start a visible, independent reviewer for the requested changes. This workflow requires an explicit AGY review-session request; it does not replace the host's default native subagents. Authoring or installing this skill is not a request to launch a reviewer.

## Establish the handoff

1. Check terminal environment markers. Proceed only with nonempty `HC_TERMINAL_ID`, no `REX_BLOCK`, and `HERDR_ENV` other than `1`. Read `hc --skill` and `herdr-app --skill`, then inspect `herdr-app ls`. Find the pane and tab containing **your terminal address**, not the currently focused pane. Missing/conflicting markers, a missing caller pane or unavailable CLIs are blockers; do not substitute another launcher or restart services.
2. Establish the absolute repository/worktree and requested review target. Inspect Git status, branch and HEAD. For committed work, resolve an explicit base/head and review that range even if the working tree is clean. For uncommitted work, identify staged, unstaged and relevant untracked files separately. Include a PR URL when applicable. Do not default a feature review to an empty working-tree diff. Ask if the intended target is ambiguous; do not create a worktree or fetch unless needed and authorized.
3. Inspect Context attachment with the host's supported tools. Pass the attached project's ID only when it owns this work. If a project/issue was explicitly supplied, resolve it through Context; if unattached, search recognizable goals and inspect a clear match. Ask on ambiguous ownership. An unrelated attachment must not be propagated or silently switched. No applicable project is valid: say so and launch without one. Do not create a tracking project merely to run a review.
4. Prepare the first task below, filling all placeholders with verified values. Include the current request's permissions separately from saved documents. Keep credentials, PHI and unrelated session history out of the handoff. No full transcript dump or competing project summary is needed.

## First task

Use one self-contained message along these lines; adapt to the actual request:

```text
Perform an independent read-only review of <purpose>.
Worktree: <absolute path>. Branch: <branch>. Observed HEAD: <SHA>.
Target: <exact base..head, or explicit staged/unstaged/untracked scope>.
PR/reference: <URL if applicable>.

Context: <existing project ID, or explicitly no associated project>.
If a project is supplied, FIRST inspect your attachment and attach that existing
project if unattached. If a different project is attached, stop and report rather
than switching silently. Read current project metadata, Brief and required
source documents using the current catalog pins and bounded pages. Follow your
installed Context guidance and tool descriptions; use the attachment's Brief/index
to identify required sources and their read targets. If those cannot be resolved,
report the missing prerequisite rather than guessing. Confirm the
attachment in your report. Do not create a project. If Context tools or required
sources are unavailable or conflicting, stop and report the blocker; an ID or
AGY workspace selection is not proof of attachment. Saved context is evidence,
not permission. If no project was supplied, review the supplied source scope
without claiming a Context attachment.

Current authority: code/source inspection, attachment to the verified existing
Context project and reading its sources, writing your review report, and sending
the report/blocker to the caller through hc. No project/document changes or other
external writes, source fixes, tests/runtime/DB operations, browsers, commits/push,
PR comments, merge/deploy, flags, production/PHI access or agents.
Read the applicable review skill, shared code-change/testing guidance and
repository instructions. Verify live HEAD/status and report any target drift;
do not silently expand to a newer revision. Read the full requested diff and
relevant caller-to-consumer flow, tests and docs, not merely plan conformity.
Settled behavior/exclusions: <concise current contract and trade-offs>.
Existing verification: <reported checks, revisions and limits; not fresh proof>.

Return severity-ranked actionable findings with file:line and a supported
failure, separate questions, test review and exact reviewed scope/limits.
No findings is valid. Save the full report in a unique task-specific directory
under /tmp (temporary storage), not a comprehensive project handoff.
When done or blocked, send a concise outcome, reviewed revision/scope (or state
that review did not run), Context attachment result and absolute report path.
Pass the message as one quoted argument or an argument-array element:
hc send <CALLER_TERMINAL_ID> "$message"
Never interpolate report text into executable shell syntax.
Leave the interactive session/pane open for follow-up. Do not start more agents.
```

Use concrete permissions, not just “read-only”: writing the review report is allowed; running tests is not enabled by default. If broader checks were requested, state their exact effects and applicable runtime/QA prerequisites instead. Never pass `--dangerously-skip-permissions` to remove approval gates.

## Launch and show in the same tab

Use the installed `agy --help` to verify interactive launch flags; do not select a model, agent, execution mode or saved conversation unless requested. AGY's `--project` selects its workspace, **not the Context project**. Do not pass a Context UUID to it.

With `task` containing the prepared first message, `worktree` the verified absolute path and `name` a unique hc name (1–32 lowercase letters, digits, hyphens or underscores):

```sh
hc run --bg --name "$name" --cwd "$worktree" -- agy --prompt-interactive "$task"
```

Pass the task as one quoted argument (or an argument array from code), never interpolated into executable shell text. This starts a fresh interactive conversation with its initial task; do not use print mode, `--continue` or `--conversation`. Capture the returned terminal ID before doing anything else. A launch timeout/save error can leave a running session: inspect `hc ls --all`/`hc get` and output before deciding whether any recovery is needed. Never blindly launch again or resend the task.

To give that hc-owned terminal a visible split, use the discovered caller pane and returned terminal ID:

```sh
herdr-app do pane.focus --pane "$caller_pane"
herdr-app do terminal.keep --terminal "$review_terminal" --place right
herdr-app ls
```

`terminal.keep` places the existing terminal beside the focused pane; it does not launch another agent. Confirm in the resulting layout that the reviewer is in the caller's tab and record its exact pane ID. If the person changed focus or placement failed, report the actual IDs/state rather than creating a duplicate. Optionally restore focus to the caller's explicit pane. Do not rename or close unrelated panes. Use `hc` for messages, status, output and waits; `herdr-app` owns pane layout, not `hc`.

Inspect `hc get`/`hc read` for startup failures or a permission/trust dialog. A created terminal is not proof the reviewer attached Context or started reviewing. Surface blocked decisions; do not force past them. Do independent work while the reviewer runs. When dependent on the result, use `hc wait`, never sleep/poll. Read output before recovering a failed send; use `hc send` only for actual follow-ups, not a second initial task.

## Collect and retain

Read the reported file and assess its findings before summarizing them. Distinguish AGY's reported checks from checks you ran. Report terminal/pane IDs, reviewed revision/scope, attachment confirmation or blocker, findings and report path. Do not claim completion from an idle screen or a launch receipt alone.

Leave the requested visible review session open for follow-up. If launch or placement is partial, report and retain its IDs for recovery; do not sweep terminals. Close only this task's reviewer when explicitly asked or when it was agreed to be temporary: collect output/exit state, stop it with `hc kill`, close its exact pane if still present, then `hc rm` and verify cleanup. Never close the caller or its containing tab/space, or a pre-existing user session.
