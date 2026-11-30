---
name: rex-lifecycle
description: Apply alongside rex when using terminals or processes. Clean up task-owned temporary resources while preserving user-managed consoles and persistent services.
---

# Rex lifecycle

Follow the upstream `rex` skill for commands and required approvals.

- When creating a resource, retain its exact IDs and whether it is temporary or persistent. Reusing an existing resource does not transfer ownership.
- Once a temporary resource is no longer needed, collect its output and exit status, stop any remaining task-owned process, then close its block and verify cleanup. A timeout is not completion; `--keep-open` is not a cleanup exemption.
- Leave production/user-managed consoles, shared services and intentionally retained resources open unless the user explicitly asks to close them—even if the agent created them.
- Close only the recorded task-owned block, never a containing tab/session or the agent’s own pane. If ownership is uncertain, ask; do not sweep old terminals or force-kill processes.
- Briefly report anything left open and why, including cleanup failures.
