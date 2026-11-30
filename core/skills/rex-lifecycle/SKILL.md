---
name: rex-lifecycle
description: Supplement the upstream rex skill with ownership, retention and cleanup rules whenever Rex terminals or processes are created, reused, inspected or closed. Clean up task-owned temporary resources without disturbing consoles, persistent services or other work.
---

# Rex lifecycle

Use this alongside the upstream `rex` skill whenever using Rex. Read that skill and its installed CLI guide for commands; this supplement owns lifecycle decisions, not Rex syntax. Existing tool approvals and specialist rules still apply. Reading this skill does not authorize a sweep of old terminals.

## Before creating or reusing

- Decide whether the resource is temporary for this task or intended to remain available. Reuse a suitable existing terminal/service when safe, but reuse does not transfer ownership or authorize stopping it.
- Retain the exact returned host/session/block IDs and the resource's purpose and intended lifetime in the task's working context. Labels, focus, matching directories and an idle-looking prompt do not establish ownership.
- Use `--keep-open` only when output must remain available after exit. It retains the pane, not a cleanup exemption. For restartable services, follow upstream guidance to run from an interactive shell.

## When its purpose is complete

For a task-owned temporary resource, clean up after collecting the result—not merely when the whole conversation ends:

1. Inspect output and process state; collect the exit status and preserve needed evidence before discarding scrollback. A wait timeout is not completion. Do not interrupt a still-needed job just to tidy the UI.
2. If a temporary service is no longer needed, stop its foreground process using the upstream procedure and verify it stopped. Process exit and pane closure are separate: an interactive shell or retained pane may remain.
3. Close only the recorded temporary block once its output is no longer needed. Verify closure; a block may already have disappeared on exit. Never close a containing tab/session as a shortcut, or close the agent's own pane/session.

Failed tests also need inspection and evidence before cleanup. If stopping or closing fails, report the remaining IDs and blocker; do not force-kill processes or broaden the target to make cleanup succeed.

## Leave these open

- Production or other user-managed interactive consoles, even if the agent opened them: let the user decide whether to keep or close them.
- User-created/shared services, intentionally persistent sessions and resources the user explicitly requested to remain open for inspection.
- Anything whose ownership, current use or intended lifetime is uncertain: inspect or ask before stopping or closing it.

These exceptions take precedence over task completion. Close them only on an explicit, appropriately scoped user request and through the required tool/approval flow. Never use age, inactivity or a failed command alone as permission.

At handoff, briefly report anything left open with its exact IDs, purpose and reason for retention, distinguishing intentional retention from incomplete cleanup. Successful routine cleanup needs no per-terminal narration.
