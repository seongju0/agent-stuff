# Fresh native Pi conversation

Read this only for the conditional manual native route in [pi-session](../SKILL.md), not before the normal `pi_session_start` tool path. Herdr Core and the desktop app remain external prerequisites; herdr-chat owns its host/mod/companion, not this skill. Do not install them, change personal settings or launch a TUI first just to convert it.

## Check the supported route

Read current `herdr-app --skill` and `herdr-app commands`. Confirm `tab.new` supports `space`, `mod`, `props` and `focus`, and that the installed `chat` mod and its configured host/runner are available. Use the actual app home (`HERDR_APP_HOME` when configured), not an old checkout path. The host configuration is `mods/chat/config.json`; personal overrides are `data/herdr-chat/settings.json` beneath that home.

Inspect only the effective Pi command/arguments needed for this launch; do not dump credentials/environment or rewrite settings. Configured Pi arguments are forwarded: existing resume/session/fork selectors, startup prompts or noninteractive flags can defeat a fresh, bare conversation even when new tab props omit them. If the effective command cannot be established as suitable, explain the conflict and use the TUI route before creating native resources, or ask if the requested options cannot be preserved. Do not silently ignore custom command behavior or run a remote working directory against a local host; if the installed native route cannot serve the requested machine/space, choose the supported TUI route before effects.

## Create and identify one chat

**Show the new native tab and leave it in the foreground.** Only shown slots start a new mod copy; an already-initialized hidden chat can keep running, but a never-shown `--focus false` chat does not start its host. Do not automatically restore the previous tab. A strict no-focus-change request uses TUI before native effects; do not create an inactive native tab and then call its lack of a host a failure.

Generate a unique `c-<UUID>` chat ID. Construct `props_json` as a real JSON object containing only the fresh conversation's identity, provider and verified absolute working directory:

```json
{"chat":"c-<new UUID>","provider":"pi","cwd":"<absolute worktree>"}
```

Use the caller's verified space and requested name, or lowercase `pi` when omitted (preserving native automatic titles):

```sh
herdr-app do tab.new --space "$caller_space" --name "$tab_name" --folder "$worktree" --mod chat --props "$props_json" --focus true
```

Do not add `argv`, `task`, `session` or `afterPid`, reuse another chat ID, or invoke the focus-dependent `new-chat.pi` shortcut. This is fresh creation, not `/herdr-chat`, `/tui` or Continue as chat. This creates one native tab with its own Pi backend, not a separate TUI followed by a conversion. Do not select an unrelated destination or reuse the caller's conversation.

Record returned space/tab/mod-pane IDs. The view starts its host asynchronously: creation does **not** return the final Core terminal address. Locate that host through read-only Core metadata with both `herdr-chat.chat=<chat ID>` and `herdr-chat.role=host`. Match it to the current registry `data/herdr-chat/chats/<chat ID>.json` (`chat`, `terminal`, `pid`), verify it is a live host in the requested tab/space, and retain its Core address. Labels alone can survive recovery into a shell; ambiguity is a blocker, not permission to start another host. Do not copy or report the registry's connection token.

After the first showing, host initialization may still be pending. No observed host, a timeout or early Core idle is not a confirmed failure; inspect the exact attempt without additional focus changes or a duplicate launch. Follow the installed wait flow, then report pending/blocked if readiness cannot be established.

## Readiness, choices and first task

Use the installed host's `inspect` CLI for this chat and its actual state directory, with a bounded wait for `phase=idle` (read that CLI's current help). Invoke its configured runner, including Node when required; do not assume a historical executable path. Filter to necessary metadata rather than copying conversation contents. Confirm the provider is Pi, the expected cwd, a fresh session file and idle/clear dialog/queue state before the first send. Existing user/assistant work or queued startup input is not a valid fresh bare launch; startup notices alone are not prior work. Core `hc wait` alone cannot establish this: the host reports idle before Pi initialization finishes.

Fresh `model`/`thinking` tab props are **not** selectors; those props only participate in existing-session handover. For explicit choices, the current host API supports `op set_model` with `{"model":"provider/model-id"}` and `op set_thinking` with `{"level":"requested-level"}`. Apply supported choices only to this ready, idle chat before its first task and verify the resulting state. Otherwise retain normal Pi defaults. Surface unsupported choices; do not change global settings or substitute another model.

For an explicit requested name, also use the ready host's `op set_name` with `{"name":"requested name"}` before task delivery and verify `sessionName` and the tab label. Names matching provider IDs such as `pi` are otherwise treated as launcher-owned and can be replaced by the first conversation title. Apply this for every explicit name, including `pi` and long names; do not arbitrarily truncate. Check the current layout first rather than awaiting an unnecessary change event when the label already matches. Omitted names need no name operation.

For a bare launch, stop once readiness is verified; do not invent a task or Context attachment. With a task, write the complete UTF-8 task verbatim with separately labeled current permissions and saved grounding references directly through normal filesystem tools to a unique private `/tmp` directory (`0700`), exclusive file (`0600`). Do not put the full task in subprocess argv, shell text or tab props. Start bare, then use `hc send` once to the verified Core host with a SHORT plain instruction to read the COMPLETE file using normal tools, continue bounded reads until complete, follow task/current permissions, and report inability to read rather than guess. The host accepts ordinary prompt text: **`@/path/first-task.txt` is not CLI file expansion here**. Do not send the file's full contents as an argv argument. Use normal Core draft handling, never forced Enter or direct socket prompt-send. Retain the file after native creation dispatch even after instruction observation; manual removal requires inspected complete-read evidence.

Distinguish observation of the exact external user instruction in the host timeline (possibly provisional) from complete file ingestion and the requested Context/source result. A notice or send receipt alone is not instruction observation. Verify complete reading through the child's actual read results/acknowledgment, and confirm attachment separately. Preserve uncertain delivery and report it rather than resending or switching to TUI. Use `hc read` and the child's substantive result for completion, not a launch/send receipt. Native hosts are independent Core roots, not caller-owned child terminals: use the explicit originating-terminal notification in the first-task contract, not `hc wait --children` or native-subagent final-report assumptions.

## Failed startup

Use the parent skill's fallback rule. If a native tab was created, it must no longer be able to start/recover a host before a replacement TUI is safe. Closing only a connection, seeing idle or observing one host exit does not establish that while its mod remains able to restart. Preserve dialogs, uncertain delivery and any conversation that may already contain work; do not close them merely to force fallback.

These are source-grounded instructions, not a claim that a live provider, first-task ingestion, Context attachment or end-to-end fallback was exercised by authoring this skill.
