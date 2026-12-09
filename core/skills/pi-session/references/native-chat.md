# Fresh native Pi conversation

Read this before the native route in [pi-session](../SKILL.md). Herdr Core and the desktop app remain external prerequisites; herdr-chat owns its host/mod/companion, not this skill. Do not install them, change personal settings or launch a TUI first just to convert it.

## Check the supported route

Read current `herdr-app --skill` and `herdr-app commands`. Confirm `tab.new` supports `space`, `mod`, `props` and `focus`, and that the installed `chat` mod and its configured host/runner are available. Use the actual app home (`HERDR_APP_HOME` when configured), not an old checkout path. The host configuration is `mods/chat/config.json`; personal overrides are `data/herdr-chat/settings.json` beneath that home.

Inspect only the effective Pi command/arguments needed for this launch; do not dump credentials/environment or rewrite settings. Configured Pi arguments are forwarded: existing resume/session/fork selectors, startup prompts or noninteractive flags can defeat a fresh, bare conversation even when new tab props omit them. If the effective command cannot be established as suitable, explain the conflict and use the TUI route before creating native resources, or ask if the requested options cannot be preserved. Do not silently ignore custom command behavior or run a remote working directory against a local host; if the installed native route cannot serve the requested machine/space, choose the supported TUI route before effects.

## Create and identify one chat

**Show the new native tab and leave it in the foreground.** Only shown slots start a new mod copy; an already-initialized hidden chat can keep running, but a never-shown `--focus false` chat does not start its host. Do not automatically restore the previous tab. A strict no-focus-change request uses TUI before native effects; do not create an inactive native tab and then call its lack of a host a failure.

Generate a unique `c-<UUID>` chat ID. Construct `props_json` as a real JSON object containing only the fresh conversation's identity, provider and verified absolute working directory:

```json
{"chat":"c-<new UUID>","provider":"pi","cwd":"<absolute worktree>"}
```

Use the caller's verified space and requested/useful name:

```sh
herdr-app do tab.new --space "$caller_space" --name "$tab_name" --folder "$worktree" --mod chat --props "$props_json" --focus true
```

Do not add `argv`, `task`, `session` or `afterPid`, reuse another chat ID, or invoke the focus-dependent `new-chat.pi` shortcut. This is fresh creation, not `/herdr-chat`, `/tui` or Continue as chat. This creates one native tab with its own Pi backend, not a separate TUI followed by a conversion. Do not select an unrelated destination or reuse the caller's conversation.

Record returned space/tab/mod-pane IDs. The view starts its host asynchronously: creation does **not** return the final Core terminal address. Locate that host through read-only Core metadata with both `herdr-chat.chat=<chat ID>` and `herdr-chat.role=host`. Match it to the current registry `data/herdr-chat/chats/<chat ID>.json` (`chat`, `terminal`, `pid`), verify it is a live host in the requested tab/space, and retain its Core address. Labels alone can survive recovery into a shell; ambiguity is a blocker, not permission to start another host. Do not copy or report the registry's connection token.

After the first showing, host initialization may still be pending. No observed host, a timeout or early Core idle is not a confirmed failure; inspect the exact attempt without additional focus changes or a duplicate launch. Follow the installed wait flow, then report pending/blocked if readiness cannot be established.

## Readiness, choices and first task

Use the installed host's `inspect` CLI for this chat and its actual state directory, with a bounded wait for `phase=idle` (read that CLI's current help). Invoke its configured runner, including Node when required; do not assume a historical executable path. Filter to necessary metadata rather than copying conversation contents. Confirm the provider is Pi, the expected cwd, a fresh session file and idle/clear dialog/queue state before the first send. Existing user/assistant work or queued startup input is not a valid fresh bare launch; startup notices alone are not prior work. Core `hc wait` alone cannot establish this: the host reports idle before Pi initialization finishes.

Fresh `model`/`thinking` tab props are **not** selectors; those props only participate in existing-session handover. For explicit choices, the current host API supports `op set_model` with `{"model":"provider/model-id"}` and `op set_thinking` with `{"level":"requested-level"}`. Apply supported choices only to this ready, idle chat before its first task and verify the resulting state. Otherwise retain normal Pi defaults. Surface unsupported choices; do not change global settings or substitute another model.

For an explicit requested name, also use the ready host's `op set_name` with `{"name":"requested name"}` before task delivery and verify `sessionName` and the tab label. Names matching provider IDs such as `pi` are otherwise treated as launcher-owned and can be replaced by the first conversation title. Ordinary useful launch names need no extra name operation.

For a bare launch, stop once readiness is verified; do not invent a task or Context attachment. With a task, send its complete UTF-8 text once to the verified Core host using `hc send`, as a safely quoted data argument. The host accepts ordinary prompt text: **`@/path/first-task.txt` is not CLI file expansion here**. A private transport file (directory mode `0700`, file mode `0600`) may hold the text, but send its contents, not an `@file` token or a replacement instruction to read the file.

Verify ingestion through actual turn progression or the child's acknowledgment and confirm the requested Context/source result. Preserve uncertain delivery and report it rather than resending or switching to TUI. Use `hc read` and the child's substantive result for completion, not a launch/send receipt. Native hosts are independent Core roots, not caller-owned child terminals: use the explicit originating-terminal notification in the first-task contract, not `hc wait --children` or native-subagent final-report assumptions.

## Failed startup

Use the parent skill's fallback rule. If a native tab was created, it must no longer be able to start/recover a host before a replacement TUI is safe. Closing only a connection, seeing idle or observing one host exit does not establish that while its mod remains able to restart. Preserve dialogs, uncertain delivery and any conversation that may already contain work; do not close them merely to force fallback.

These are source-grounded instructions, not a claim that a live provider, first-task ingestion, Context attachment or end-to-end fallback was exercised by authoring this skill.
