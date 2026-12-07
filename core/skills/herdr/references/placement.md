# Open an interactive session in a new tab

Read current `herdr-app --skill` and `herdr-app commands` before launch. Authoring or installing a skill does not authorize starting a session.

Find the caller's space by matching `HC_TERMINAL_ID` in `herdr-app ls`, not by assuming the currently shown space is the destination. Use its space ID, a verified absolute worktree and a meaningful tab name; preserve an explicitly requested name.

Build `argv_json` as a JSON argument array for the interactive agent, including its initial task when supplied. Paths and tasks are array values, not executable shell fragments. Create exactly one new tab:

```sh
herdr-app do tab.new --space "$caller_space" --name "$tab_name" --folder "$worktree" --argv "$argv_json" --focus false
```

This keeps the shown space and selected tab unchanged. The command starts a Core-backed terminal directly; do not start another copy through `hc run` or `terminal.keep` first. Use `hc` afterward for readiness, output, messages and waits.

Capture returned space/tab/pane/terminal IDs and verify placement and startup through read-only layout/Core inspection. Creation does not prove that the task ran or Context attached. On timeout or partial failure, inspect the existing IDs before recovery; never blindly launch again. Retain partial IDs and report the limitation.

Leave user-requested sessions open unless explicitly temporary. Follow the parent skill's task/permission/reporting contract and `herdr`'s ownership rules for cleanup.
