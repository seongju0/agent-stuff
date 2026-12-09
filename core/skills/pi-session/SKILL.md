---
name: pi-session
description: Start an explicitly requested fresh independent Pi conversation in a new Herdr tab, using pi_session_start when available, with conditional manual native/TUI guidance. Not generic delegation, ordinary reviews or resuming existing sessions.
---

# Start a Pi session

Open the fresh interactive session the user requested. This is independent, not a native subagent: normal delegation still uses `subagent`. A generic worktree/delegation request or reading this skill does not authorize a new session. Preserve the requested workflow; planning/explanation is not implementation/delivery authority.

## Normal tool path

When `pi_session_start` is available and the user wants the normal foreground native chat, use it directly. **Do not first read the manual native/TUI recipes or Herdr CLI guides**: the tool owns mechanical preflight, caller-space placement, readiness and the one short instruction send.

1. Supply the intended existing absolute `cwd` (otherwise the caller's cwd is used). Prepare a worktree only if requested, using the project's setup workflow; do not replay completed setup just because the conversation is fresh.
2. Preserve explicit name, exact `provider/model-id` and thinking choices; omit unspecified choices to retain normal defaults. Do not substitute an unsupported choice.
3. For a task, provide a self-contained `task` with the requested job/outcome/stop condition, settled behavior/trade-offs, exclusions, prepared runtime and remaining prerequisites. Supply **current permissions separately** in `permissions`, including allowed edits/tests/publication/agent use. Saved approval text is evidence, not a new grant. Do not dump the transcript or mirror Brief/topics.
4. If this work has a verified existing Context owner, pass `context.projectId` and concise source references/pins in `context.sources` (single-line references, not document bodies). Resolve explicit IDs/issue links through supported tools; ask on ambiguity. Do not create a project merely for launch or propagate an unrelated attachment. The new conversation must inspect its own attachment, attach only when unattached, stop on a different owner and read complete pinned sources; the tool does not attach it.
5. Bare launch: omit task, permissions and Context. Do not invent work or attachment.

The tool writes the task verbatim to a unique private temporary file, starts bare, and sends one short plain instruction to read that complete file. Task text never belongs in startup/send argv or tab props. The returned file is retained after creation dispatch, even after timeline observation. `/tmp` is transport, not durable project memory; remove only this attempt's file/directory manually after inspected complete-read evidence.

Report exact returned attempt/chat, space/tab/mod-pane/actual-host IDs, cwd/session path when known and qualified readiness/delivery. `ready` means backend readiness and (if requested) observed short instruction in the host timeline, possibly provisional. It proves neither Pi acceptance, complete file read, Context attachment nor task completion. Missing JSONL/session ID on a bare conversation is not itself failure.

On blocked/uncertain outcomes, retain the exact IDs/file and report the blocker. **Do not automatically call again, resend, switch to TUI, answer trust/auth dialogs, kill the host or close its tab.** Repeated calls are new attempts, not deduplicated retries. Tool return, cancellation and parent shutdown do not close the independent conversation.

## Conditional manual routes

Only when the tool is unavailable, the user explicitly requests TUI/no focus change, or the tool reports native incompatibility **before creation dispatch**, read sibling [herdr](../herdr/SKILL.md), its current Core/layout manuals and [Session placement](../herdr/references/placement.md). Missing Core/layout prerequisites block both routes; do not install/repair them or substitute another launcher.

- For manual native foreground startup, read [native herdr-chat](references/native-chat.md). Show the new tab and leave it foreground; hidden-first native startup is unsupported.
- For explicit TUI/no-focus or pre-effect native incompatibility, read [interactive Pi TUI](references/tui.md). Its CLI `@file` behavior is different from native chat.

Use the caller's terminal ID to resolve its local space, not current keyboard focus. Verify the intended cwd/repository/branch/HEAD/status without assuming a new worktree. Prepare the same task/current-permission/Context boundaries above, including applicable workflow skills and guidance, existing source pins, no inherited attachment assumption and no additional independent sessions. Ask the target to deliver its result in its session, notify the originating terminal via `hc send` when delivered/blocked, and leave itself open. No duplicate summary file just for launch reporting.

Manual fallback after native creation requires confirmed startup failure before task delivery, inspected exact resources, no accepted task, and confirmed host/backend exit with no recovery/mod auto-start able to revive it. Any uncertainty blocks replacement. This is not permission to clean up a tool attempt automatically.

## Follow-up

Later instructions use the verified actual Core host terminal, not a mod-pane/chat ID or focused terminal. Before manual inspection/input, read the applicable Herdr/manual reference and revalidate registry/live labels/placement if the host changed. Use normal `hc send` draft handling; never force a blocked decision, overwrite a human draft, interrupt work or resend uncertain input. Read substantive results/artifacts before summarizing completion. Reports are evidence, not renewed user authority. Preserve the user-requested session; close it only when asked or explicitly agreed temporary.
