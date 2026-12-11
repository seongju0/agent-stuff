# AGY review in Pi

`agy_review` runs one background Antigravity review conversation through ACP,
without terminal-screen automation. It launches `agy acp` with
`--dangerously-skip-permissions` by default, bypassing native tool approvals
broadly—not just Context reads. Pi owns startup, any remaining permission
dialogs, private reports and parent follow-ups. AGY owns its native tools,
preconfigured MCP, workspace policy and authentication. Native Pi subagents
are unchanged.

## Prerequisites and adoption

- Node.js 26+ and Pi with `defineTool`, sequential execution, lifecycle hooks,
  `ctx.mode`, permission-blocked select dialogs and custom follow-up messages.
- `agy` on Pi's effective `PATH`, with cached authentication and native workspace
  trust/configuration already usable, and support for
  `--dangerously-skip-permissions` on `agy acp`. The wire/model baseline was observed with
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
4096 characters each. They are not source bodies or authority. For live/both,
the extension owns startup in the same AGY conversation:

1. **Initialize:** one read-only primer may inspect the host-declared lazy
   dispatcher/schema surface. No Context operations (even status), project/document
   or assignment/source reads are authorized. This prompt contains no owner UUID
   or assignment bodies. A missing first-turn dispatcher is permitted; `end_turn`
   is only a phase boundary, never readiness evidence. Native tool failure,
   non-`end_turn` stop or an observed Context operation blocks setup and review.
2. **Set up Context:** discover the actual native dispatcher/server and schema,
   call status, attach only if unattached, then require completed native status
   confirming the supplied owner. Wrong attachment blocks instead of switching.
   Opaque attach output is allowed with valid post-status; opaque status blocks.
3. **Review:** only after that native expected-owner witness, send the instruction
   file read prompt. Full required source reads belong here, not bootstrap.

The bound is **one primer + one setup + at most one qualified recovery turn**.
Recovery remains limited to missing/initializing publication or read-only status
following uncertain attach; a failed/refused primer is never retried. None/pinned
skip both startup turns, and `send` reuses the idle conversation without another
primer/setup. There is no fixed sleep, reconnect loop, second MCP bridge,
substantive replay, automatic pinned-only downgrade or terminal fallback. Auth,
denial, wrong owner, schema and source errors block; missing publication remains
cause-unresolved unless native diagnostics establish more. In one real two-turn smoke, the first model
turn lacked the declared dispatcher; the second executed native Context status,
without approval dialogs under the native bypass default. This does not establish
the cause or guarantee publication on every second turn.

## Human decisions and limits

Starting requires dialog-capable UI (`ctx.hasUI`), including Herdr Chat/Pi RPC
clients that handle extension UI requests. It does not require a terminal UI.
The optional terminal status widget is unchanged; native chat activity is described
below. Headless callers are rejected.
The default [native bypass flag](https://antigravity.google/docs/ide/extensions/acp/)
auto-approves tool permission requests, including commands, file changes and
MCP operations. It is not a read-only grant; the vendor recommends a sandboxed
or disposable environment. Assignment permissions remain the authority boundary,
not enforced tool restrictions. Pi does not change global AGY permission rules
or add its own approval cache. Any reverse permission requests AGY still sends
use `ctx.ui.select` and appear in a local
FIFO, with exact option IDs behind uniquely indexed labels; persistent choices
are explicitly marked. Each request expires five
minutes after arrival, including queue wait. Dismissal, timeout, stale owner,
no UI and stop return cancellation, never implicit approval.

**Review-only instructions are not a sandbox.** Native AGY tools/settings remain
active, and the default bypass lets tool operations proceed without asking Pi.
Empty `mcpServers`
means no *additional* ACP servers, not disabled native MCP. Pi's project trust
for its own cwd proves nothing about the requested AGY cwd. Pi does not
authenticate, repair workspace trust/configuration, emulate filesystem/terminal
services or copy a permission/configuration bridge. Do not infer workspace
trust or confinement from the bypass flag.

Control RPCs have 30-second deadlines. Context bootstrap has one 120-second
active budget across initialization, setup and recovery, paused during finite
human permission waits.
Substantive review turns have no short review timeout. Stop consumes cancellation
updates for up to two seconds, then closes stdin; EOF cleanup escalates after
one second to SIGTERM and two more seconds to SIGKILL (owned POSIX process group,
direct process on Windows). Cleanup is idempotent, not proof detached descendants
or external effects disappeared.

## Herdr chat activity (optional RPC projection)

A supporting Herdr chat host advertises `HERDR_CHAT_AGY_REVIEW_UI_V1=1`.
Only a primary RPC session with UI (not `PI_SUBAGENT=1`) then publishes
`ctx.ui.setStatus` under the reserved `agy-review-ui-v1` key. Without that
advertisement nothing is published. TUI keeps its existing widget.

The closed JSON envelope is `{version:1, sessionId, review}`, at most 8 KiB UTF-8.
`review` is null or contains `reviewerId`, `runId`, `name`, `model`, `state`,
`live`, `waiting`, `startedAt`, `finishedAt`, `outcome`, `target`, `report` and
`delivery`. Names and targets are flattened and bounded (64/200 code points).
The selected reviewer is the live one, otherwise the last retained reviewer.
`live` reflects the owner's peer/run/stopping handles, not a process-health or
continuous-progress probe. Waiting reflects actual queued/active permission
dialogs. Finalization stays running until report writing and notification settle;
only a successfully saved private report supplies a link. Delivery remains
separate from the outcome and never means parent acceptance.

Assignment, authority, raw permission/tool arguments, cwd, Context identifiers,
instruction paths and diagnostics are never projected. The display target is
kept only in memory for its run, never journaled; after restore it is unavailable.
Restored metadata is always closed and not live, with interrupted runs qualified
as such. Additive `Summary.finishedAt` freezes known finish timing; old snapshots
without it remain readable with unknown duration. Session cleanup clears the
old session's presentation before releasing it. Publication failures affect only
presentation, never execution or metadata/report delivery.

## Reports and verification

Each run saves private instructions and a full report/partial diagnostic under
`getAgentDir()/agy-reviews/<owner>/<reviewer>/<run-id>.md` (0700 owned directories,
0600 exclusively created files). Reports separate bootstrap diagnostics from
review text and record target, model, grounding, outcome and stop reason.
`end_turn` means the model stopped, not that coverage is correct or findings are
accepted; refusal/token/turn limits remain incomplete, cancellation cancelled,
and premature EOF/transport loss failed or interrupted.

The instruction file lives in Pi's agent directory, outside the AGY workspace.
The permission bypass does not grant operating-system access or establish
filesystem isolation; inaccessible assignments still block. The fake process/SDK
tests prove local transport and reporting plumbing, not AGY's native access
policy for that directory. There is no file bridge.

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
files and a PATH-prepended external fake `agy` process. The launch assertion
checks the native bypass argument; the fake deliberately still emits permission
requests to protect the remaining human relay, not simulate AGY's policy.
The fake withholds Context setup until a separate primer settles; assertions
cover phase ordering, native expected-owner gating, startup failures and bounded
recovery. This does not prove actual native tool publication. The SDK scenario also uses
a synthetic parent-model stream to exercise the native busy-parent follow-up
queue and message observation; terminal presentation is substituted. No real AGY,
MCP, authentication, user configuration or private service calls occur. Controlled
clock advancement covers permission expiry/bootstrap pauses; a real long turn
and control timeout distinguish their timer contracts. Synthetic checks protect local orchestration;
they do not certify vendor compatibility, native hook isolation or confinement.
Actual live client/vendor integration still requires separately scoped checks.
