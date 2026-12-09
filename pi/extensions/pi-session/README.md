# Independent Pi session start

`pi_session_start` opens one fresh foreground native herdr-chat tab in the caller's local Herdr space. Use it only when the user explicitly requests an independent Pi conversation; ordinary delegation still uses `subagent`.

## Use

All fields are optional except `permissions` when `task` is supplied:

| Input | Meaning |
| --- | --- |
| `cwd` | Existing absolute directory; defaults to the caller's cwd (leading `@` normalized) |
| `name` | Explicit session/tab name; omitted keeps native automatic titles |
| `model`, `thinking` | Exact `provider/model-id` and supported thinking level; omitted retains normal defaults |
| `task`, `permissions` | Verbatim task and separate current authority, not a new permission grant |
| `context` | Existing `projectId` and optional `sources` references (≤32 single-line entries, ≤4096 characters each), only with a task |

The extension validates native configuration, writes a unique private `/tmp/pi-session-*/task.md` directly (directory `0700`, file `0600`), starts bare, then sends one short plain instruction to read the complete file. Full task text never goes into subprocess argv or tab props. Bare launch creates no transport file and sends nothing. The target, not this tool, reads the file, follows workflow guidance and confirms any Context attachment.

Results include exact attempt/chat and known location/host/session-path IDs with `ready`, `blocked` or `uncertain`, operation stage and creation/delivery state. `ready` means the backend is ready and any requested short instruction was observed in its timeline, possibly provisionally. It does **not** establish Pi/task acceptance, complete file reading, Context attachment or task success. A bare JSONL file may not exist yet; no Pi session ID is fabricated.

After creation dispatch the file is retained even if instruction observation succeeds. Manual removal requires inspected complete-read evidence. Before dispatch unused transport is removed. Uncertain effects are not retried, resent, replaced or rolled back. The independent tab/host/backend remains alive on return, cancellation and parent shutdown; only local CLI/observer resources are released. Repeated calls create distinct attempts.

## Prerequisites and adoption

Requires current Pi extension APIs (`defineTool`, sequential execution, structured output), Node 26+, a local caller `HC_TERMINAL_ID`, `herdr-app` and Herdr Core `hc`, and an installed native herdr-chat mod/host. The configured Pi executable must resolve to its stock package's declared binary; absolute Node/hc and the native host shim must be available. Reads `HERDR_APP_HOME` (otherwise `~/.config/herdr-app`), its `mods/chat/config.json`, and optional `data/herdr-chat/settings.json`. Settings are never rewritten. Opaque wrappers, agent-directory overrides, unsafe/malformed configured startup args and remote/ambiguous placement are rejected before creation. Authentication/trust dialogs are reported, never answered.

To adopt manually, copy or link **this entire directory** into `~/.pi/agent/extensions/pi-session/`, preserving existing resources/settings; or add its `index.ts` to your existing Pi extension paths. Integrate the narrow dedicated-tool exception from [`core/AGENTS.md`](../../../core/AGENTS.md) selectively and adopt the matching [`pi-session` skill](../../../core/skills/pi-session/SKILL.md); do not overwrite personal instructions wholesale. Installation/reload is a separate user decision. No installer or native herdr-chat edits are included.

The normal tool path skips long manual recipes. Explicit TUI/no-focus requests, missing tool or pre-effect native incompatibility use the skill's conditional manual references. There is no TUI backend, session manager, task monitor, automatic fallback or native-resource cleanup in this tool.

## Checks

Run `node pi/extensions/pi-session/tests/test.mjs` and `npm test` using the existing Pi package (`PI_TEST_PACKAGE_ROOT` may select it). Tests load the real extension through Pi and use real temporary files/config with synthetic external hc/herdr-app/host executables; they do not launch a real app/Core/provider. These checks protect local orchestration and projection, not live shown-tab timing, actual file consumption, model skill activation, Context attachment or independent runtime lifetime.
