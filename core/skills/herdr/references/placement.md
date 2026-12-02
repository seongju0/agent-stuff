# Place a requested interactive session

Read this before a session-launch workflow changes Herdr layout. Use current `herdr-app --skill` and `herdr-app commands`; the installed API, not this example, determines supported arguments. Do not launch a session merely to test placement.

## Resolve the destination and focus policy

Find the caller's space/tab/pane by matching `HC_TERMINAL_ID` in `herdr-app ls`. A different space/tab may currently be shown; never treat focus as the destination. Resolve an explicitly requested different destination separately. Use IDs, not potentially duplicate display names, for existing targets. Name new spaces/tabs meaningfully, preserving an explicitly requested name.

Default to **no navigation or keyboard-focus change**. Never call `pane.focus`, `space.select`, `tab.select`, `agent.focus` or focus-and-restore as a workaround. Restore still causes a visible jump and can override the person's intervening navigation.

| Requested destination | Current native support without navigation |
| --- | --- |
| New tab in caller's space | `tab.new` with explicit `space`, `folder`, `name`, `argv` and `focus:false`. Keeps the shown space and target space's selected tab. |
| New space plus first tab | `space.new` with explicit `name`, `tab`, `folder`, `argv` and `focus:false`. For local work specify `machine:""`. Keeps the shown space/tab; if no space was shown, Herdr shows the new one. |
| New pane in caller's tab | Installed `pane.split` has an explicit `pane` target but no `focus` argument; `terminal.keep` has neither an anchor pane nor `focus`. Non-disruptive splitting is not established. |

For a no-focus pane request, check whether the installed API has since added explicit target **and** focus control. If not, stop **before launch** and ask whether the user prefers a non-focusing new tab or accepts a focus-changing split. Do not invent `focus:false` on unsupported commands, silently substitute a tab, launch a hidden worker instead, or modify the app to fill this gap. The same applies to any other destination whose requested focus policy cannot be honored. An explicit request to focus a new session permits `focus:true` where supported.

## Create exactly one session

Given `argv_json` containing a JSON argument array for the interactive agent (including an initial task if desired), `worktree` the verified absolute directory, and verified IDs/names:

```sh
herdr-app do tab.new --space "$caller_space" --name "$tab_name" --folder "$worktree" --argv "$argv_json" --focus false
```

Or, for a new local space and its first named tab:

```sh
herdr-app do space.new --name "$space_name" --tab "$tab_name" --folder "$worktree" --machine '' --argv "$argv_json" --focus false
```

These native layout commands start Core-backed terminals directly. Do not first start another copy through `hc run`. Use `hc` afterward for readiness, output, messages and waits. Do not use `terminal.keep` to place an already running worker when it cannot honor the focus/destination policy; decide the placement path before launch.

If the user explicitly accepts a focus-changing split, `pane.split` targets the caller's exact pane:

```sh
herdr-app do pane.split --pane "$caller_pane" --direction right --argv "$argv_json"
```

Current `pane.split` has no `folder` argument. When the launch must enforce a directory, build this argv wrapper as JSON, substituting values as array elements rather than shell text:

```json
["/bin/sh", "-c", "cd \"$1\" && shift && exec \"$@\"", "session-launch", "/absolute/worktree", "pi", "--", "<initial task>"]
```

The fixed shell program changes directory and execs the supplied argv; paths/tasks are positional arguments, not executable shell fragments. Substitute the intended agent argv after the worktree; omit its task arguments for a bare launch. Use an equivalent supported native cwd mechanism if the current API provides one. Do not assume the caller's shell cwd matches the requested worktree.

Capture returned space/tab/pane/terminal IDs and inspect `herdr-app ls`/`status` to verify actual placement and selected state without changing it. Creation is not proof the agent started, the task ran, or Context attached. On timeout/partial failure, inspect the created IDs and Core state before recovery; never blindly create a second session. Retain partial IDs and report the limitation. Leave user-requested interactive sessions open unless explicitly temporary; follow the parent skill's task/permission/reporting contract and `herdr`'s ownership rules.
