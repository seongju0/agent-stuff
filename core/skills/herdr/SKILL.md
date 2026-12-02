---
name: herdr
description: Route Herdr terminal and process work through the current session's environment and installed CLI guidance. Use before creating, inspecting or managing Herdr terminals, agents, background processes, spaces, tabs or panes, or when Herdr/Rex markers are missing or conflicting. Not for ordinary short shell/file commands or generic delegation.
---

# Herdr

Use the installed CLI's current manual, not a copied command guide. Inspect `HC_TERMINAL_ID`, `HERDR_ENV` and `REX_BLOCK` before terminal/session operations; CLI availability alone does not select the environment.

## Select and load

| Environment | Required guidance and tools |
| --- | --- |
| Nonempty `HC_TERMINAL_ID`, `HERDR_ENV` not `1`, empty `REX_BLOCK` | **Herdr Core:** run `hc --skill` and follow it for programs, agents, messages, output, waits and cleanup. Before inspecting/changing spaces, tabs or pane layouts, also run `herdr-app --skill` and use `herdr-app`. |
| `HERDR_ENV=1` with no Core or Rex marker | **Unsupported legacy environment:** report that this workflow requires Herdr Core or Rex. Do not use the older `herdr` CLI. |
| Nonempty `REX_BLOCK`, empty `HC_TERMINAL_ID`, `HERDR_ENV` not `1` | **Rex:** read the upstream `rex` and sibling `rex-lifecycle` skills instead; do not launch through Herdr. |
| Missing markers or more than one active environment | Use read-only environment/process checks and installed CLI help/skill output to diagnose. If unresolved, ask which environment to use before inspecting or controlling its sessions. Missing markers do not prove the agent is outside Herdr. |

Never set markers to bypass routing or safety checks. A missing/failing selected CLI is a blocker, not permission to substitute another launcher. Do not restart the person's app/core to repair a task unless asked.

## Work in the selected environment

- In Core, `HC_TERMINAL_ID` is a terminal address, not a pane ID. Discover the caller's pane/tab through `herdr-app ls`, matching its terminal address rather than assuming current keyboard focus.
- Before placing a requested new interactive session, read [Session placement](references/placement.md). Default to no focus/navigation change; new tabs/spaces support `focus:false`, while a non-focusing same-tab split requires verified API support or a user decision. Do not focus-and-restore as a workaround.
- Terminal routing does not authorize starting agents or change the host's delegation policy. Use native subagents by default where configured; an independent interactive session needs an explicit request or required workflow. This skill grants no data/service access or permission bypass.
- Track exact task-owned resource IDs. Follow the selected CLI's readiness, messaging and wait behavior; collect actual output and exit state before reporting success. Do not infer completion from a launch receipt or blindly replay an uncertain launch/send.
- Once finished, stop remaining task-owned processes, close temporary task-owned resources and verify cleanup. Leave user-managed consoles, shared services and intentionally persistent sessions open unless asked to close them. Never close the agent's own pane or a containing tab, workspace or session. Ask if ownership is uncertain.

External prerequisites: Herdr Core's `hc` and the Herdr app/`herdr-app` for layout work (not bundled here); upstream `rex` and sibling `rex-lifecycle` only on the Rex branch. For application-specific setup/tests, use the project's runtime guidance separately.
