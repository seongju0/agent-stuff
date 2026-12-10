# AGY review in Pi

`agy_review` runs one background Antigravity review conversation through ACP,
without terminal-screen automation. Pi owns startup, human permission dialogs,
private reports and parent follow-ups. AGY owns its native tools, preconfigured
MCP, workspace policy and authentication. Native Pi subagents are unchanged.

## Prerequisites and adoption

- Node.js 26+ and Pi with `defineTool`, sequential execution, lifecycle hooks,
  `ctx.mode`, permission-blocked select dialogs and custom follow-up messages.
- `agy` on Pi's effective `PATH`, with cached authentication and native workspace
  trust/configuration already usable. The wire/model baseline was observed with
  Pi 1.8.0 and AGY 1.5.28; this extension does not install or configure either.
- For live Context: the existing AGY Context MCP and its native lazy-dispatch
  hooks must provide conversation-isolated attachment. Pi does not copy MCP
  configuration, credentials, its own attachment or a session identity. The child
  environment omits parent `CONTEXT_SESSION_ID`, `PI_SESSION_ID` and
  `PI_SESSION_FILE` bindings without changing parent environment or native
  configuration/store paths. The observed native route supplies `_session_id` through hooks; the model must
  omit it. A status witness confirms the project, not universal hook isolation.

Copy this complete directory to a Pi extension location, such as
`~/.pi/agent/extensions/agy-review/`, or merge its `index.ts` path into your
existing `settings.json` `extensions` array. Preserve all existing settings;
there is no installer or automatic migration. The three TypeScript files are
self-contained and require no adjacent native subagent files or dependencies.
Use the shared [agy-review skill](../../../core/skills/agy-review/SKILL.md) for
review handoffs and the separately retained explicit interactive/non-Pi route.
Loading/reloading or installing requires the user's authority; repository tests
do not perform adoption.

## Caller contract

The single tool is sequential. `spawn` requires `name`, an existing absolute
`cwd`, `target`, `assignment`, separate current `permissions` and `context`.
`model` is an optional exact advertised **family-plus-thinking** AGY ID,
defaulting to `gemini-4-neon-high`. It must uniquely map to AGY's advertised
split family and thinking options. Family-only/orchestrator IDs are unsupported,
even when advertised; the runtime fails rather than inventing a thinking level
or selecting a fallback. It changes only mismatched values and confirms both
final settings.

| Action | Meaning |
| --- | --- |
| `spawn` | Reserve the one conversation, save private instructions and return `accepted: true`, `state: starting`, `reviewerId` and `runId` **before** ACP initialization, model selection or Context readiness. |
| `send` | Require `id` and a fresh `target`, `assignment` and `permissions`; continue only the same live idle conversation/configuration. Closed conversations cannot resume. |
| `status` | Passive retained/live metadata, optionally filtered by `id`; no launch, readiness probe or retry. Use for explicit inspection/recovery, not waiting. |
| `stop` | Require `id`; cancel active work and close the owned process, including idle. Partial effects are not rolled back. |

Only one conversation can remain live, **including idle**. Stop it before a new
spawn. Reports arrive as automatic parent follow-ups; continue independent work
or yield with a pending update instead of polling. A parent-turn abort does
not cancel accepted work. Explicit stop, session replacement/reload, tree
navigation and shutdown close it. Only metadata is restored from the active
branch; no process, readiness flag, uncertain assignment or report is replayed.

### Grounding modes

| Mode | Inputs and qualification |
| --- | --- |
| `none` | Forbid `projectId` and `sources`; no attachment requested or verified. |
| `pinned` | Forbid `projectId`; require nonempty `sources` and complete relevant material in the assignment or explicitly accessible files. No claimed attachment. |
| `live` | Require the existing owning project UUID; optional source references. |
| `both` | Require the existing owner UUID and nonempty pinned references/material. Normally appropriate for an associated project. |

References are at most 32 nonblank single-line identity/version/read targets,
4096 characters each. They are not source bodies or authority. Live modes use
preparatory discovery/schema/status, attach only if unattached, then completed
native status confirming the owner. A wrong attachment blocks instead of
switching. Opaque large attach output is allowed when followed by valid status;
opaque required status blocks. Full source reads belong to the subsequent
substantive turn, not bootstrap.

One settled preparatory follow-up is allowed only for missing/initializing tool
publication or a read-only status check after uncertain attach. There is no
fixed sleep, reconnect loop, second MCP bridge, substantive replay, automatic
pinned-only downgrade or terminal fallback. Auth, denial, wrong owner, schema
and source errors block; missing publication remains cause-unresolved unless
native diagnostics establish more. The intermittent first-turn symptom was not
reproduced or explained by the prior bounded integration probes.

## Human decisions and limits

Starting requires dialog-capable UI (`ctx.hasUI`), including Herdr Chat/Pi RPC
clients that handle extension UI requests. It does not require a terminal UI;
only the optional status widget is TUI-only. Headless callers are rejected.
AGY's reverse permission requests use `ctx.ui.select` and appear in a local
FIFO, with exact option IDs behind uniquely indexed labels; persistent choices
are explicitly marked. Each request expires five
minutes after arrival, including queue wait. Dismissal, timeout, stale owner,
no UI and stop return cancellation, never implicit approval.

**Review-only instructions are not a sandbox.** Native AGY tools/settings remain
active, and already permitted operations may never ask Pi. Empty `mcpServers`
means no *additional* ACP servers, not disabled native MCP. Pi's project trust
for its own cwd proves nothing about the requested AGY cwd. No authentication,
workspace-trust bypass, filesystem/terminal service emulation or copied
permission/configuration bridge is supplied.

Control RPCs have 30-second deadlines. Context bootstrap has one 120-second
active budget across its turns, paused during finite human permission waits.
Substantive review turns have no short review timeout. Stop consumes cancellation
updates for up to two seconds, then closes stdin; EOF cleanup escalates after
one second to SIGTERM and two more seconds to SIGKILL (owned POSIX process group,
direct process on Windows). Cleanup is idempotent, not proof detached descendants
or external effects disappeared.

## Reports and verification

Each run saves private instructions and a full report/partial diagnostic under
`getAgentDir()/agy-reviews/<owner>/<reviewer>/<run-id>.md` (0700 owned directories,
0600 exclusively created files). Reports separate bootstrap diagnostics from
review text and record target, model, grounding, outcome and stop reason.
`end_turn` means the model stopped, not that coverage is correct or findings are
accepted; refusal/token/turn limits remain incomplete, cancellation cancelled,
and premature EOF/transport loss failed or interrupted.

**Native instruction-file access is not yet verified.** The instruction file
lives in Pi's agent directory, outside the AGY workspace. Real AGY may request
permission to read it or return an inaccessible-assignment blocker. The fake
process/SDK tests prove local transport and reporting plumbing, not AGY's native
access policy for that directory; there is no file bridge or policy bypass.

Only metadata, paths, bounded diagnostic summaries and delivery state enter
`agy-review-state` entries. A custom `agy-review-report` follow-up contains up to
8000 answer characters plus the full path. Save is attempted before notification;
notification/save failure never triggers another review. `queued` means the API
accepted a notification attempt; `observed` means matching `message_end` was seen,
not parent assessment or exactly-once/crash-proof delivery. Owner departure retains
evidence without injecting it into the replacement branch. The parent must read
and assess actual findings before summarizing them.

Run `node pi/extensions/agy-review/tests/test.mjs`, then repository `npm test`.
The focused suite uses the installed real Pi loader/schema and SDK, real temporary
files and a PATH-prepended external fake `agy` process. The SDK scenario also uses
a synthetic parent-model stream to exercise the native busy-parent follow-up
queue and message observation; terminal presentation is substituted. No real AGY,
MCP, authentication, user configuration or private service calls occur. Controlled
clock advancement covers permission expiry/bootstrap pauses; a real long turn
and control timeout distinguish their timer contracts. Synthetic checks protect local orchestration;
they do not certify vendor compatibility, native hook isolation or confinement.
Actual live client/vendor integration still requires separately scoped checks.
