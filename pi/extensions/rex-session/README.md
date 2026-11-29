# Rex sessions and research

Open a fresh Pi conversation in a **visible named Rex tab**, or delegate a bounded
research question whose reports return to the originating Pi conversation. This
extension controls only the local Rex server through its CLI; it does not create
Rex sessions, start services, or launch remote work.

```text
Parent Pi → rex_research_start → named tab in the caller's Rex session
Worker Pi → rex_research_report → session-bound disk mailbox → parent follow-up
Parent Pi → rex_research_guide  → same mailbox → worker follow-up
```

Independent handoffs use `rex_new_session` and do not report back automatically.
Native Pi subagents remain a separate facility; this extension does not register,
replace, or change their tools. The `rex_research_*` tools are available directly
for explicitly requested research delegation; no `research` skill is required.

## Requirements and migration

Requires interactive Pi inside Rex (`REX_BLOCK`), the `rex` executable, and the
Pi APIs used by the repository's shared model/launcher helpers. The installed CLI
guide is available with `rex __internal skill`.
The adapter uses `whoami`, `ls`, `session inspect`, `window new`, `block inspect`,
and the block `process` and `program_status` methods. `whoami` must identify a
local Unix endpoint; inspected blocks must belong to that host. The caller's
`REX_SERVER` selection is preserved. A selected remote endpoint is refused before
launching work, never silently replaced with the default local server.

Only Rex-owned worker records and terminal IDs are accepted. Other integrations'
records, files and terminals are not imported, converted, deleted or controlled.
Existing worker identities cannot launch nested agents.

## Copy this pane’s ID

Run `/rex-id` in Pi to show and copy the full `block:…` ID of its Rex pane.
It verifies the pane is live and contains this Pi process before copying. Only
the ID goes on the clipboard, so it can be pasted into another agent’s request:

```text
Send a message to block:<full-id> using Rex, then press Enter.
```

The notification includes `rex send -b <id> "message"` and
`rex send-key -b <id> enter` examples. If clipboard access fails, the ID remains
visible for manual copying. Missing or stale Rex context produces a warning
without copying. The ID targets the terminal pane, not a particular Pi
conversation: check what is running before sending. The command does not send
input, start a session, or change focus.

## Public tools

### `rex_new_session`

Parameters:

| Field | Meaning |
| --- | --- |
| `workspace` | Existing Rex **session** full ID or exact unique label; defaults to the caller's session |
| `cwd` | Existing local directory; relative to caller cwd |
| `label` | New visible tab name; nonempty and not beginning with `-` |
| `model` | Optional exact available physical `provider/model`; no substitutions or virtual routers |
| `handoff` | Nonempty task-brief file; sent as user instructions |
| `appendSystemPrompt` | Nonempty file of session-wide system guidance, not temporary phase instructions |

Paths resolve from the caller cwd, not the child's cwd. Without `model`, the
independent Pi session uses its normal defaults. The `/rex [workspace]` command
accepts `--cwd`, `--label`, `--model`, `--handoff`, and
`--append-system-prompt` with the same meanings.

The launcher allocates a Pi session file, then invokes:

```text
rex --autostart=false window new -s SESSION LABEL --focus=false -c CWD \
  --shell=none --json -- env PI_CODING_AGENT_DIR=... \
  REX_RESEARCH_DIR=... REX_RESEARCH_WORKER=... PI_COMMAND ARGS...
```

Arguments are passed directly, never interpolated into shell code. Legacy child
research environment values are cleared. The visible tab does not take focus.

Success returns `details: SessionResult`. A failure **after launch starts** returns
`isError: true` and `details: { session: SessionResult, message }`. Earlier
validation failures throw. Callers must support both shapes:

| Result field | Meaning |
| --- | --- |
| `backend` | `"rex"` |
| `terminalId`, `paneId` | Rex block ID, when known |
| `workspaceId` | Rex session ID |
| `tabId` | Rex window ID, when known |
| `sessionId`, `sessionPath` | Pi conversation identity and JSONL file |
| `name`, `label`, `cwd`, `model` | Launch metadata |
| `handoff`, `appendSystemPrompt` | Resolved guidance paths, when supplied |
| `launchState` | `created`, `starting`, or `started` |
| `deliveryState` | `not_requested`, `not_submitted`, `unconfirmed`, or `accepted` |

Handoff acceptance requires the exact initial user message in the allocated Pi
session file while its Rex terminal is live. No-handoff startup requires a live
terminal with Pi reporting `idle`, `working`, or `done`. Startup confirmation has
a 60-second deadline. A created tab is not itself proof that Pi accepted a task.

Known block/window IDs survive malformed responses, failed acceptance, and
nonzero CLI exits with a parseable receipt. A timeout without a receipt may leave
an unknown-effect tab: inspect existing Rex state and the allocated Pi file
before deciding what to do. **Never blindly retry, relaunch, or resend.**

### `rex_research_start`

Parameters: `tasks: [{ label, brief }]` (1–4), optional `model`,
`appendSystemPrompt`, `workspace`, `cwd`, and `reportDirectory`.

Research always stays in the caller's Rex session. An explicit `workspace` is
validation, not relocation. Workers use the parent's exact available physical
model unless explicitly overridden. Each worker gets a visible `Research: LABEL`
tab, a preallocated `rex-research-worker` Pi entry, and a handoff plus appended
system guidance containing the original assignment and mandatory boundaries.

Workers investigate only their question, do not edit repositories, publish,
mutate external systems, expose secrets/PHI, or spawn agents. The Rex launch tools
also reject worker callers. Without `reportDirectory`, source guidance excludes
operational and patient-bearing data, sensitive copies, and unknown provenance.
A file-only workflow must supply its own authorized source/privacy workflow in
its appended guidance; a directory is not permission to investigate sensitive
data. Tools are not a security sandbox or a grant of additional authority.

Returns `details: { run, workers, model, status, message }`:

- `run` is the absolute run directory, containing `run.json`, worker identity
  bindings, briefs, and mailbox files.
- Each worker has `id`, `label`, optional `session`, and optional `error`.
- `status` is `launched`, `partial`, or `failed`, based on accepted handoffs.
- `failed` also sets `isError`; `partial` retains successfully accepted workers
  and every known failed-session receipt. Do not relaunch the whole run.

The call waits for startup/acceptance only, **not research completion**. Reports
arrive asynchronously; do not poll terminals or wait on the parent terminal.

### `rex_research_report`

Worker-only parameters: `summary` and `report`. Requires the original bound Pi
conversation; a copied/forked identity does not authorize reporting.

Without `reportDirectory`, `report` is full Markdown. The extension writes it to
the run's private `reports/` directory and sends the summary plus report path.

With `reportDirectory`, `report` must be a single absolute path to an existing
regular file inside that existing directory. Lexical and canonical containment
checks reject traversal and symlink escapes. The supplied summary is replaced by
`Shareable report: PATH`; only this path notification is transported. This is
**file-only transport, not content sanitization**: the worker must review and
sanitize the artifact before submitting. The same rule covers partial results,
blockers, and follow-ups. Inline sensitive findings must never be passed to this
tool (tool arguments themselves are part of the worker conversation).

Returns `details: { report, message }` after writing the parent mailbox. Updated
reports receive new mail IDs and can be submitted after every follow-up.

### `rex_research_guide`

Parameters: `run`, `worker` (`worker-1` through `worker-4`), and `guidance`.
Only the owning parent Pi conversation may guide its successfully launched Rex
worker. The extension verifies the immutable Pi binding, current worker identity
published at startup/tree navigation, exact local Rex block/session, and that the
publishing Pi PID remains in the block's live process tree. Switched/forked Pi
conversations, exited processes, moved blocks, and legacy backends are refused.
Guidance is queued as a follow-up; nothing is typed into a terminal.

## Delivery and persistence

`rex-research-run`, `rex-research-worker`, and `rex-research-mail` records are
session/branch scoped. Runs are restored only for their original owner. The
worker environment is `REX_RESEARCH_DIR` and `REX_RESEARCH_WORKER`; persisted
worker entries allow resuming without those values. Immutable
`WORKER.session.json` bindings prevent a new Pi conversation inheriting worker
privileges. `WORKER.active.json` records the current Pi ID, block, and PID so
guidance cannot target a replacement process or a switched conversation.

**Worker tabs persist across parent exit.** They are visible Rex tabs, not
parent-owned child processes: ending the parent Pi process does not terminate
them. Workers may continue and submit reports to their disk mailbox while the
parent is absent. Reports remain on disk; only the original owning Pi session,
resumed interactively on a branch containing the run, can resume receiving them.
A new or forked parent session does not inherit that ownership. There is no
automatic worker-tab termination or mailbox cleanup.

A one-second unreferenced timer checks disk mailboxes only in interactive mode.
Messages use `triggerTurn: true, deliverAs: "followUp"`: busy or approval-blocked
work is not interrupted, and idle sessions resume automatically. Reports are
explicitly untrusted evidence, not user instructions. Pending mail is not marked
durable until it appears on the active Pi branch; a cleared queue can be retried.
Shutdown and tree navigation invalidate in-flight delivery checks. Delivery
errors warn without deleting reports. Temporary run directories are not cleaned
automatically; they are not durable project knowledge.

## Checks

Run the focused synthetic suite:

```sh
node pi/extensions/rex-session/tests/test.mjs
```

It loads the actual extension through Pi, allocates temporary Pi session files,
and supplies a fake `rex` executable at the vendor boundary. No real workers,
services, app changes, remote connections, or research calls are made. The suite
covers launch arguments and acceptance, partial-effect receipts, model/local and
workspace gates, worker restrictions, asynchronous delivery/deduplication and
queue recovery, file-only containment and summary replacement, follow-ups,
restoration, fork/owner checks, and legacy non-control. This does not prove a
real installed Rex/Pi launch or app rendering; those need separately authorized
live verification. Repository-wide `npm test` remains the integration owner's
check.
