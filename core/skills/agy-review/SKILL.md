---
name: agy-review
description: Launch a fresh interactive Antigravity (agy) reviewer in a requested Herdr pane, tab or space, optionally attach the associated Context project, and collect its review through hc. Use when asked to start an AGY review session or obtain an AGY second opinion; not for ordinary in-process reviews or generic delegation.
---

# AGY review session

Start a visible, independent reviewer for the requested changes. This workflow requires an explicit AGY review-session request; it does not replace the host's default native subagents. Authoring or installing this skill is not a request to launch a reviewer.

## Establish the handoff

1. Read the sibling [herdr skill](../herdr/SKILL.md) and its Core/layout CLI guidance. This workflow requires an unambiguous Herdr Core environment and an identifiable caller pane; other environments are blockers, not permission to substitute a launcher. Inspect `herdr-app ls` and find the pane and tab containing **your terminal address**, not the currently focused pane.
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
If a project is supplied, FIRST discover Context through the host's MCP server
listing and lazy tool dispatcher. Do not infer unavailability from absent direct
context_* tool declarations. In AGY, the plugin server is normally context_context;
read the tool schema at the location provided by the host (currently
~/.gemini/antigravity-cli/mcp/context_context/context_session.json), then invoke:
call_mcp_tool({"ServerName":"context_context","ToolName":"context_session",
               "Arguments":{"action":"status"}})
Follow the actual host schema/server identity if different. The plugin hook owns
session-ID injection; do not invent or copy _session_id. Use the same dispatcher
for subsequent Context tools, reading their schemas as needed. If discovery,
the dispatcher or the call fails, report the exact missing mechanism/error and
checks attempted, not merely that no direct context_* tools were listed.
After inspecting your attachment, attach that existing project if unattached. If a different project is attached, stop and report rather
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

## Launch without stealing focus

Read [Session placement](../herdr/references/placement.md) and resolve the destination/focus policy **before launch**. Preserve a requested same-tab pane, new tab or new space. Default to no focus/navigation change. The current native API supports this for new tabs/spaces, but not a guaranteed non-focusing split; for that conflict ask whether the user accepts a focus-changing pane or prefers a non-focusing tab. Do not silently substitute placement, focus the caller first, or focus-and-restore.

Use installed `agy --help` to verify interactive flags. Do not select a model, agent, execution mode or saved conversation unless requested. AGY's `--project` selects its workspace, **not the Context project**; never pass a Context UUID to it.

Build argv as `["agy", "--prompt-interactive", "<prepared first task>"]`, with the task as one argument, never executable shell text. Use the selected native placement command from the shared reference, including explicit folder and destination IDs/names. For an accepted split, use the reference's cwd-safe wrapper if required. Native layout commands start the Core-backed terminal directly; do not also start a copy via `hc run` or use focus-dependent `terminal.keep`.

This starts a fresh interactive conversation with its initial task. Do not use print mode, `--continue` or `--conversation`. Capture all returned IDs and verify placement, selected state and startup through read-only layout/`hc get`/`hc read` inspection. A timeout or partial failure can leave a live session: inspect existing IDs/state before recovery, never blindly launch again or resend the initial task.

A created terminal is not proof the reviewer attached Context or started reviewing. Surface permission/trust decisions rather than forcing past them. Do independent work while it runs; when dependent on the result use `hc wait`, never sleep/poll. Use `hc send` to the returned terminal for actual follow-ups without changing focus, not for a second initial task; inspect output before recovering an uncertain delivery.

## Collect and retain

Read the reported file and assess its findings before summarizing them. Distinguish AGY's reported checks from checks you ran. Report terminal/pane IDs, reviewed revision/scope, attachment confirmation or blocker, findings and report path. Do not claim completion from an idle screen or a launch receipt alone.

Leave the requested visible review session open for follow-up. If launch or placement is partial, report and retain its IDs for recovery; do not sweep terminals. Close only this task's reviewer when explicitly asked or when it was agreed to be temporary: collect output/exit state, stop it with `hc kill`, close its exact pane if still present, then `hc rm` and verify cleanup. Never close the caller or its containing tab/space, or a pre-existing user session.
