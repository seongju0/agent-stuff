---
name: herdr
description: Use Herdr Core's installed CLI guidance for terminal and process work. Read before creating, inspecting or managing terminals, agents, background processes, spaces, tabs or panes, or when the Herdr environment is unidentified. Not for ordinary short shell/file commands or generic delegation.
---

# Herdr

Use the installed CLI's current manual, not a copied command guide. Before terminal/session operations, verify a nonempty `HC_TERMINAL_ID` in the current environment. It identifies the calling Core terminal; CLI availability alone does not establish a valid environment. If the marker is missing or the environment appears nested/conflicting, diagnose with read-only environment/process checks and installed CLI help; ask if unresolved before inspecting or controlling sessions. Do not set markers to bypass checks or substitute another launcher.

Run `hc --skill` and follow it for programs, agents, messages, output, waits and cleanup. Before inspecting/changing spaces, tabs or pane layouts, also run `herdr-app --skill` and use `herdr-app`. A missing/failing CLI is a blocker; do not restart the person's app/core to repair a task unless asked.

## Work in the selected environment

- `HC_TERMINAL_ID` is a terminal address, not a pane ID. Discover the caller's pane/tab through `herdr-app ls`, matching its terminal address rather than assuming current keyboard focus.
- Before placing a requested new interactive session, read [Session placement](references/placement.md). Default to no focus/navigation change; new tabs/spaces support `focus:false`, while a non-focusing same-tab split requires verified API support or a user decision. Do not focus-and-restore as a workaround.
- Terminal routing does not authorize starting agents or change the host's delegation policy. Use native subagents by default where configured; an independent interactive session needs an explicit request or required workflow. This skill grants no data/service access or permission bypass.
- Track exact task-owned resource IDs. Follow the CLI's readiness, messaging and wait behavior; collect actual output and exit state before reporting success. Do not infer completion from a launch receipt or blindly replay an uncertain launch/send.
- Once finished, stop remaining task-owned processes, close temporary task-owned resources and verify cleanup. Leave user-managed consoles, shared services and intentionally persistent sessions open unless asked to close them. Never close the agent's own pane or a containing tab, workspace or session. Ask if ownership is uncertain.

External prerequisites: Herdr Core's `hc` and the Herdr app/`herdr-app` for layout work (not bundled here). For application-specific setup/tests, use the project's runtime guidance separately.
