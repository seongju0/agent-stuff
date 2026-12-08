# Native background subagents

Delegate a self-contained assignment to a fresh Pi conversation, keep working, and receive its terminal report automatically. New children use **normal native tool and resource discovery**, not a fixed coding-only tool list.

```text
parent spawn → independent Pi in target cwd → acceptance receipt
                         │
             normal extensions, MCP, Context and policies
                         │
             supported dialog → owning parent's UI
                         │
             own turn + owned descendants settle
                         ↓
parent follow-up ← saved full final answer + bounded report
```

Availability is not permission. Assignments still own source roles, authorized effects, worktree/file boundaries and whether further delegation is allowed. Children inherit OS permissions and normal credential discovery; they are not sandboxes. They do not inherit the parent's conversation, Context attachment, project Brief or previous approvals.

## Adoption and prerequisites

Copy this whole directory and the adjacent [`lib/`](../lib/) helpers into the corresponding Pi extension location, preserving their relative layout. Pi discovers `subagent/index.ts`; support modules are not additional entries. The current manager entry is explicitly included in each ordinary child, so matching nesting/lifecycle support does not require installing a second copy first. Do not replace personal settings, credentials or unrelated extension files.

Requires Node 26+ and Pi 1.6.0. The launcher uses public `parseArgs` and the SDK's `dist/utils/paths.js` helpers through `getPackageDir()` to match native CLI path semantics. Missing helpers fail explicitly. The CLI owns extension-load failures, tool exposure and provider initialization. Blocking dialogs during `session_start`, before RPC accepts its first `get_state`, are an unsupported startup prerequisite: launch fails immediately without submitting the assignment or displaying a parent modal. Configure such providers before launching.

Normal provider files, settings and auth remain live and owner-managed. No installer, migration, automatic trust consent or configuration rewrite is supplied. Ordinary spawning does not require adjacent Context or the optional web-search source unless normal configuration requires them.

## Calls and reporting

```javascript
subagent({
  action: "spawn",
  name: "inspect-parser",
  message: "Inspect /absolute/worktree/src/parser.ts. Read-only; no further agents or external effects. Return findings and evidence, then stop.",
  cwd: "/absolute/worktree"
})
```

- `spawn`: requires a unique `name` and nonempty `message`. Optional `model` is an exact physical `provider/model`; optional `instructions` is additional system-instruction text, not a file path. Identify required skills by absolute `SKILL.md` path and require complete reads before applicable work rather than copying skill bodies routinely.
- `send`: continues an idle saved child by `id` or `name`. It preserves model, cwd, instructions, startup resource identities and transcript; it does not replay the original assignment. Busy sends reject.
- `stop`: cancels owned dialogs, aborts work and closes the process. It cannot undo edits or external effects. A later explicit `send` can reopen the conversation.
- `status`: inspects owned child metadata and latest result paths for recovery or explicit inspection—not routine waiting.

`web`, `mcpServers` and `contextArtifacts` have been removed from NEW calls, including false/empty values and direct calls. They reject before capability preflight, child reservation or persistence. There is no replacement capability selector. Old saved snapshots remain privately supported as described below.

Model precedence is explicit `model`, then current typed `--subagent-model`, then the parent's physical model. Virtual-router aliases are not physical models. The manager's own flag is forwarded transiently so nested defaults survive; it is not stored in the startup snapshot. Explicit/flagged choices use normal child thinking defaults; otherwise the parent's thinking level is retained.

**Acceptance is not completion.** After acceptance continue independent work. If the next step depends on the result and no independent work remains, end the response with a brief pending update; the automatic follow-up resumes the parent. Do not sleep, poll status, ping children or watch files for completion. Do not claim the whole task complete while required results remain pending.

The manager saves the child's full final answer in `<run-id>.md` and forwards up to 8,000 answer characters with outcome, bounded diagnostic and evidence paths. This native saved final answer is the default stage report; do not require a duplicate summary file. Reports are delegated evidence, not new user instructions or authority. Delivery is tracked separately as `pending`, `queued`, `delivered` or `retained`. Known delivery failures and interruption retain evidence; there is no durable replay or crash-proof exactly-once promise.

### Skill-based assignments

Put the assignment, supported flow, settled decisions, exclusions, accepted trade-offs, permissions, deliverable paths and stop condition in `message`. Put applicable working rules and quality gates in `instructions`.

**Native skill discovery follows normal configuration.** Pi advertises available skill names, descriptions and paths; the child reads full instructions on demand. Availability depends on normal configuration, cwd and project trust, so the child's catalog need not match the parent's. The same cwd can reuse the parent's trust decision; an alternate cwd follows normal native trust policy without a copied approval or forced denial. An available skill is not already-loaded guidance, an executable tool or permission to act.

For required stage guidance, identify the skill in `message`, preferably by absolute `SKILL.md` path, and require a full read before applicable work. A name suffices when the child's catalog resolves it unambiguously. Resolve relative supporting references from the skill directory, not the worker cwd, and require only relevant reads. The parent still reads guidance needed to orchestrate and verify, but need not read it solely to copy it into a payload.

For example, include in `message`: “Before implementing /tmp/task/spec.md, read and follow /absolute/skills/implement/SKILL.md fully and read applicable supporting references relative to that skill directory. Return scoped changes and check results in your final answer; stop after implementation and checks.” Keep task-specific boundaries such as “No commits, pushes or live service operations” in `instructions`.

Skills with `disable-model-invocation: true` are absent from automatic selection; do not select them automatically. When explicitly requested guidance requires one, provide its exact path and require a read rather than assuming `/skill:name` embedded in prose expands it. Do not delegate parent orchestrators such as deliver to stage workers. If required guidance is unavailable, report the missing prerequisite and safe partial findings; do not invent instructions, silently substitute a skill or bypass trust/access restrictions with a direct path.

Do not routinely copy skill bodies into `instructions`. Only when the assignment explicitly requires frozen guidance, supply a complete identified snapshot with its original absolute path/base directory, either as instruction text within the field limit or as a file the child must read. Never silently truncate or claim a partial copy is complete; freezing a skill does not freeze supporting files. If no additional rules are needed, omit `instructions`. Do not promote untrusted reports or external content into system instructions.

Guidance grants no tools, project trust or permissions. The parent verifies returned work against the assignment and applicable skill; a read claim or injected snapshot is not proof of compliance. These field-specific rules belong to the subagent tool.

### Research reports

Use the manager-saved full final answer as the default research report; retain
child/run IDs and the returned result path. Assign distinct document paths only
for substantive supporting detail or an explicit workflow requirement, not a
duplicate summary. Stopped conversations can reopen with `send`. Optional
documents under `/tmp/` are not permanent archival storage. Completion comes
from automatic terminal reports, not watching files.

## Native configuration and trust

Each ordinary child saves exactly:

```typescript
startup: { version: 2, resourceArgs: string[] }
```

The canonical arguments preserve explicit native tools/exclude-tools, no-tools/no-builtin-tools, extension/no-extensions, no-mcp, skills/no-skills, prompt-template/no-prompt-templates and no-context-files choices. Absence remains absence. Local CLI resource paths resolve against the original CLI startup directory; package and builtin identifiers retain their meaning. Resource identities stay fixed on reopen, while provider code/settings/auth are read live.

Session/resume, parent prompts, task/file arguments, model/provider, API keys, trust overrides and terminal cosmetics are not inherited from arbitrary argv. The core `--agent-dir <dir>` option is stripped before resource parsing, as in native startup; its effective directory is already inherited through the environment and its raw value is never captured or replayed. Arguments after `--` are parent messages, not resource or extension overrides. Any extension-specific CLI flag other than the manager's own `subagent-model` blocks ordinary spawn or process reopen before effects. Only flag names are examined, never captured values; a boolean flag may have consumed positional secret text. Use normal provider configuration or relaunch without those overrides. The launcher does not infer flag ownership/types, copy effective settings or print raw argv.

Global configuration is shared normally; trusted target-project configuration comes from the **child's cwd**, not the parent's project. The same cwd can reuse the parent's current trust decision. An alternate cwd uses native trust-store/default/global policy, without copied `--approve` or forced `--no-approve`. Untrusted project-only providers remain inactive while global tools can still work. A warning identifies that prerequisite without bypassing trust.

### Optional personal MCP policy

To apply a personal executable policy, merge into `getAgentDir()/settings.json` (normally `~/.pi/agent/settings.json`):

```json
{ "subagents": { "mcpPolicy": "extensions/my-mcp-policy.ts" } }
```

The path may be absolute, relative to the agent directory or start with `~/`. The module must default-export a Pi extension factory; async factories are awaited. For ordinary children it is the **first explicit extension**, before inherited CLI resources and the manager entry. Native fatal loading happens before `session_start` can connect MCP. Invalid/missing/throwing policy code does not silently downgrade to unprotected MCP. Project settings cannot configure this personal launcher policy. Normal provider hooks still own subsequent enforcement; disabled MCP servers are not auto-enabled.

## Dialogs and nested work

Supported confirm/select/input/editor requests are relayed asynchronously through one FIFO per manager, labeled with child name and ID. Nested relays naturally retain that label chain through native RPC UI. Only the originating child instance, generation, run, RPC and request can receive the answer. Nothing is auto-approved, remembered as reusable approval, or written as fabricated approval evidence.

Normal RPC command budgets pause while supported dialogs are queued/active, then resume their remaining time. Stop/failure cancels owned dialogs and releases pauses before stop commands. Confirm/select/input use AbortSignal and remaining timeout measured from receipt, not queue-front time. Without a supported UI the request is canceled with a diagnostic.

**Native limitations:** editor has no AbortSignal, and RPC has no remote dialog-cancel event. An editor or remotely canceled nested prompt may still need user dismissal. Stop does not await dismissal; stale answers are ignored and cannot authorize another request. Arbitrary custom/fullscreen TUI is not supported. Warning/error notifications retain child identity; meaningful error diagnostics survive later normal assistant messages.

Each ordinary manager can own four open child processes. Tool availability does not authorize delegation. Completion requires both native settlement and a positive private quiescence status from the matching manager/activity epoch, regardless of arrival order. A manager remains busy while children run/stop, reports are written or report-run IDs await delivery. A newer model run invalidates old observations; busy invalidates quiescence without losing already-seen native settlement. No descendant promise is awaited in `agent_before_settle`.

An ordinary RPC owner's aborted settlement interrupts and closes active descendants cooperatively before announcing quiescence. Root interactive accepted workers otherwise retain the existing parent-turn-abort behavior. Stop/shutdown/navigation use bounded EOF/SIGTERM/SIGKILL cleanup recursively. Forced death is not OS-tree isolation or an absolute no-orphan guarantee for independently detached deeper processes.

## Legacy saved conversations

A snapshot without `startup` is legacy; it is never migrated/backfilled. Reopen retains its old explicit tools, optional web extension, selected MCP wrapper/personal policy, and exact captured Context root/grants/pins. The generated Context wrapper is rebuilt from the saved validated snapshot, never trusted as retained executable configuration. Actual stale/unavailable reads still deny; reopen itself does not re-prepare grants. API4's reader is `context_document read`, not the historical `context_project_artifact` name. Legacy children retain `PI_SUBAGENT=1` with `PI_SUBAGENT_PROTOCOL` explicitly unset and cannot delegate through this manager.

Malformed/unknown startup versions and ordinary snapshots mixed with legacy restrictions reject before launch. No send/status/stop can replace legacy capabilities or grant broader source access.

## Inspection, ownership and evidence

The above-editor widget shows at most five active/recent children, with name, physical model, native context percentage, estimated cumulative session cost and state. Unknown context/pricing is `?`, not false zero. It touches only the `subagent` widget. Event-driven statistics are separate from billed run tokens; rendering/animation does not poll RPC.

`/subagents` opens a read-only native TUI overlay listing every owned child, including saved/closed conversations. Enter opens its native transcript; arrows/PgUp/PgDn/Home scroll, End resumes following, E expands/collapses tool details, B returns to the picker and Esc closes. Live deltas and authoritative native messages reconcile without polling; thinking bodies stay hidden and images are placeholders. Reading saved history does not launch a process or rewrite the file. Viewer errors remain local. RPC/print parents cannot open this terminal overlay.

### herdr-chat TUI handoff eligibility

The updated herdr-chat lock extension's `/herdr-chat` command requires this owner
loaded in the same Pi runtime. It asks the private in-process
`subagent:handoff-eligibility` event with version `1`, the current parent
`sessionId`, and a synchronous `reply` callback. The owner replies only for
its current session/version, with `eligible` and an optional refusal `reason`.
Missing/unsupported/stale replies are not proof of an empty child list.

This check is read-only: live RPC children (including idle), starting/stopping
children, active work and pending report delivery refuse handoff. Closed
history and retained past reports alone are allowed. It neither controls nor
migrates children, reads transcripts, nor relaxes the RPC-only inspector below.
The caller checks again immediately before graceful shutdown with no await
between the answer and shutdown request. This covers ordinary user-driven
handoff, not arbitrary extensions starting work during Pi's asynchronous
terminal drain; there is no cross-extension admission hold.

### Cooperating native host (Pi 1.8 session format)

A matching host companion can use the read-only version-1 native interface in a parent RPC session with `HERDR_CHAT_HOST=1`. It does not install/configure a host or expose child execution controls. The owner accepts closed `{v:1,id,sessionId,generation,domain:"subagent",action,input}` requests on `pi.subagent.native.request.v1` and explicitly emits correlated `pi.subagent.native.reply.v1` records. Inputs fit 128 KiB UTF-8 JSON. Actions are `describe`, `list`, `watch`, `unwatch`, `page` and `detail`. Lists separate process state/stopping, run outcome and report delivery; completed work does not imply delivered reporting.

One watch slot per parent is reserved synchronously for a server-owned token. A competitor receives `inspector_in_use`; stale-token cleanup cannot clear a newer slot. Closing/unwatching aborts only inspection, never child execution. Change notices on `pi.subagent.native.changed.v1` carry session/token/child and increasing sequence, with live events coalesced at 150 ms. Hosts add their current generation only for matching-session notices.

The native reader opens only the owner's known session file and verifies a version-3 header and child identity. It never calls the TUI `loadTranscript()` or shared `get_entries`/`get_tree`. Normal scans read at most 64 MiB; larger files use a separately checked header and 4 MiB tail. Original entries over 1 MiB are skipped without parsing. Retention is bounded independently to 10,000 compact descriptors/4 MiB descriptor data and 8 MiB projected previews. Text/thinking previews are 16 KiB, tool arguments 4 KiB and tool output 8 KiB; images are omitted. Pending/live fields are projected before native retention. Pages are at most 50 rows/256 KiB JSON; detail is at most 128 KiB JSON with codepoint-aligned owner-issued continuation offsets. Pending/live detail is only the retained preview, not full streaming content.

Only a provable contiguous current ancestry segment is displayed. Missing links, tail/retention limits, unknown trailing records and changing files have explicit partial/gap or live-only results; unsupported headers return unavailable. The reader compares bigint device/inode/size/mtime/ctime before/after and against the path, but this is a conservative metadata screen, **not a transactional snapshot**. Detail rereads revalidate entry identity/hash. Stable appends can preserve older cursors; incompatible branches/rewrites expire them. A bare in-memory tree jump before another append is not observable from disk. These budgets bound serialized retained data, not total heap/latency or unlimited history.

The existing TUI loader remains unchanged: its live full-history RPC can still exceed ChildRpc's response limit and fail a child. The new native-only path avoids that call; it does not fix or certify the TUI hazard. No sidecar index, migration or session rewrite is supplied.

At ordinary-child startup, the exact local resource marked by `HERDR_CHAT_NATIVE_EXTENSION` is excluded only when `HERDR_CHAT_HOST=1`, using Pi's same path resolver for both values. Other resources—including an unrelated same-basename extension—and startup version 2 remain unchanged. Old snapshots are not migrated.

Restore reads the active branch and current owner's records only. Reload, shutdown and navigation close workers; stale generation callbacks cannot report into another conversation. Forks do not inherit child ownership. Restored metadata appears closed without automatically restarting/replaying work. Execution requires a long-lived interactive or RPC parent; print/JSON modes reject execution.

Artifacts remain under `getAgentDir()/subagents/<owner-session-id>/<child-id>/`: instructions, native session, full run results and any legacy generated wrappers. Directories are private (`0700`), extension-written instructions/results `0600`. Treat transcripts/artifacts as sensitive. No automatic retention cleanup is supplied.

## Checks and proof boundary

```sh
PI_TEST_PACKAGE_ROOT=/absolute/path/to/pi-coding-agent \
CONTEXT_PACKAGE_DIR=/absolute/path/to/context \
node pi/extensions/subagent/tests/test.mjs

# Same environment for repository checks
npm test
```

Tests use scratch settings/stores, local `fake-mcp.mjs`, deterministic fake RPC dialogues and installed SDK/CLI sessions with synthetic model streams. They do not contact model providers, external MCP services or user stores. Context integration is visibly skipped unless `CONTEXT_PACKAGE_DIR` is supplied. The fixture's real-CLI branch adds offline catalog mode and runs the installed CLI unchanged; one case reorders only genuine outgoing settlement/quiescence records at the external transport boundary.

Real SDK/CLI scenarios exercise ordinary Context discovery, independent attachment, authorized document save/pinned readback and attachment-preserving reopen; trusted/untrusted target resources, lazy registration and native exposure; configured/registered/replacement MCP ownership and fatal-policy-before-connect; nested RPC-owner dialogs; direct leaves in both settlement orders; deferred report integration while the native pending API is false; streaming follow-up, newer activity epochs, tree abort/navigation cleanup, and a genuine asynchronous report-preparation failure after prior settlement that produces a failed report and bounded subtree cleanup without a new settlement, plus explicit same-conversation reopen. A separate genuinely deferred preparation-failure scenario records the SDK observability gap below rather than claiming automatic recovery. Deterministic RPC scenarios additionally cover queued timeout, no UI, navigation/reopen fences, editor late answers, startup-modal rejection and a human wait exceeding the unmodified 30-second command budget.

**Asynchronous delivery failure policy:** Pi 1.6.0's void `pi.sendMessage()` does not identify which message failed asynchronously. If an active ordinary RPC child emits `extension_error` with runtime origin (`extensionPath: "<runtime>"`) and `event: "send_message"`, its owning manager fails that child's active run and closes its process through the existing bounded cleanup. The failed report preserves the actual native answer and a bounded diagnostic; an explicit `send` can later reopen the saved conversation. This avoids waiting indefinitely for a settlement that failed preparation may never emit.

This is deliberately conservative: **another extension's failed message can fail the run**, even if the launcher's report was not responsible. The runtime error is not treated as proof that any particular report succeeded or failed, and no arbitrary pending reports are declared delivered or cleared to manufacture quiescence. Normal shutdown retains undelivered evidence; there is no automatic replay. Other extension errors remain diagnostic-only, and saved legacy children retain their existing behavior. This policy does not provide correlated per-report acknowledgements or crash-proof delivery.

**Remaining, reproduced SDK boundary:** when a report is already queued behind an `agent_settled` hook, a subsequent deferred preparation failure can reject the original, already-accepted RPC prompt without emitting `extension_error`. The actual SDK regression verifies that report was queued despite native pending=false, then observes idle=true with no new settlement, runtime error or delivered report. The owning assignment remains active: this policy cannot observe that failure. Explicit `stop` safely closes the subtree, but automatic failure/reporting for this path remains unresolved. No supervisor, inferred completion, SDK patch or private-state workaround is supplied. Passing checks include this documented limitation; they do not certify all asynchronous failure paths.

These checks do not prove every provider's RPC/TUI compatibility, model obedience, real-terminal focus/resize behavior, forced remote dialog dismissal or absolute orphan freedom. Live model/browser/TUI smoke testing, publication, installation and reload require separate authority. No provider proxy, selector registry, global quota or OS sandbox is included.

### Opt-in live smoke and manual acceptance

**Not part of `npm test`. This check uses existing credentials, makes real network/model/search calls and incurs provider usage costs. Run only with explicit authorization.** It requires installed Pi 1.6.0, an available exact physical model with authentication, and native `web_search` enabled through normal global configuration with direct tool exposure and working search authentication. The launcher does not inject web-search or enable it by default. Required startup configuration must already work without a blocking startup dialog.

```sh
# LIVE: credentials and paid provider usage; not an offline regression test.
node pi/extensions/subagent/tests/smoke.mjs openai/gpt-6.1-sol
```

The live smoke runs two bounded research assignments using the real model/CLI: normally configured native `web_search`, `/tmp/` report writing, automatic reporting, and reopening the stopped child for a follow-up that preserves prior evidence. It verifies one successful direct `web_search` result with IANA source metadata in the actual child transcript, the configured supported search provider, and no shell fallback. Missing or failing search is a blocker, not permission to use another route. It stops the child and removes test artifacts. **Its parent runtime is mocked**; it is not a real TUI test.

Automated checks do not establish real-terminal focus or resize behavior. Separate authorized manual acceptance in regular and fullscreen Pi should inspect a running child, resize, scroll while output arrives, then close and verify normal reporting. This requires authorization to launch live agents and is separate from the provider smoke test.

## Deliberately not built

No durable replay or crash-proof exactly-once delivery; no queued assignments, steering, role catalogs, DAGs/chains, interim reporting tools, automatic worktrees/merging, cross-session supervision, or dashboards.

## References and design provenance

Original design references reviewed against installed Pi **1.1.0** and upstream commit [`c5f5b328`](https://github.com/earendil-works/pi/tree/c5f5b3282d5e4203c085e59837ba17aeaf2829b5):

1. [Durable background subagent example](https://github.com/earendil-works/pi/blob/c5f5b3282d5e4203c085e59837ba17aeaf2829b5/packages/durable/test/examples/23-subagent-background.ts): independent conversations, background ownership, parent follow-up reports, and deduplication. This extension borrows the behavioral shape, **not** the durable runtime/checkpoints/replay.
2. [CLI reference](https://pi.dev/docs/latest/cli) and [CLI integration](https://pi.dev/docs/latest/cli-integration): model/session/resource flags; one-shot JSON versus long-lived RPC.
3. [RPC protocol](https://pi.dev/docs/latest/rpc), [commands](https://pi.dev/docs/latest/rpc-commands), and [extension UI](https://pi.dev/docs/latest/rpc-extension-ui): acceptance versus completion, cancellation, state verification, LF framing, and dialog responses.
4. [JSON event stream](https://pi.dev/docs/latest/json): authoritative `message_end` messages and final `agent_settled` completion.
5. [Extension API](https://pi.dev/docs/latest/extensions): custom tools, `sendMessage` follow-up delivery, session-scoped state, and shutdown contracts.
6. [Upstream subagent extension](https://github.com/earendil-works/pi/tree/c5f5b3282d5e4203c085e59837ba17aeaf2829b5/packages/coding-agent/examples/extensions/subagent): separate CLI processes, model inheritance, subprocess invocation, and output/error handling. Its synchronous one-shot/chain modes are not copied.
7. [RpcClient implementation](https://github.com/earendil-works/pi/blob/c5f5b3282d5e4203c085e59837ba17aeaf2829b5/packages/coding-agent/src/modes/rpc/rpc-client.ts) and [client example](https://github.com/earendil-works/pi/blob/c5f5b3282d5e4203c085e59837ba17aeaf2829b5/packages/coding-agent/examples/rpc-client.ts): command correlation, event subscription before prompting, and client lifecycle.
8. [SDK](https://pi.dev/docs/latest/sdk): the in-process alternative; RPC was chosen to retain a CLI process boundary.
9. Local [`lib/models.ts`](../lib/models.ts): physical-model validation.
10. [Terminal UI](https://pi.dev/docs/latest/tui), [widget-placement example](https://github.com/earendil-works/pi/blob/c5f5b3282d5e4203c085e59837ba17aeaf2829b5/packages/coding-agent/examples/extensions/widget-placement.ts), and local [session-task registration](../task/register.ts): above-editor widget placement, theme-aware rendering, width-safe lines, and independent widget keys.

The current launcher is checked against installed Pi **1.6.0**; the older pinned links above record design provenance, not current API authority. Live `latest` documentation can change. Recheck the installed CLI/API contracts when upgrading Pi.
