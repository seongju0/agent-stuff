# Interactive Pi TUI route

Use this for an explicit TUI request or the safe fallback conditions in [pi-session](../SKILL.md). Read installed `pi --help` for current flags. Default argv is `["pi"]`; honor explicit model/name choices, otherwise normal Pi settings. Do not add print/JSON/RPC mode, resume/continue/fork/session selection, agent-directory overrides or permission bypasses by default.

With an initial task, create a unique task-specific directory under `/tmp` (mode `0700`) and write the complete first-task text to a UTF-8 file inside it (mode `0600`). Use Pi's native file input: `["pi", "@/absolute/tmp/path/first-task.txt"]`. The `@` and absolute path are one argument. Do not put the full task in Pi's argv, interpolate it into shell code, or pipe it to Pi: large inline arguments have reproducibly caused startup SIGKILL on the observed host, and piped stdin changes interactive behavior.

Construct a real JSON argument array so paths stay data. A trusted explicitly resolved Pi executable can replace `pi` if the Core launch environment cannot find it; verify the executable rather than copying an old Node/asdf path from history. The temporary file is transport for this authorized task, not durable project memory or new permission. Keep secrets and unrelated transcript material out of it.

Launch the argv once using [Session placement](../../herdr/references/placement.md). That reference owns caller-space selection, background tab creation and location checks. Capture the returned Core terminal/pane/tab/space IDs and verify actual startup. Project trust prompts require the user's decision; do not auto-approve them, install another agent config or copy credentials.

If the task was supplied through `@file`, **do not send it again**. Confirm ingestion through actual turn progression or the child's acknowledgment, including requested Context attachment/source access. Keep the private file and exact IDs on uncertain startup; delete only this task's transport file/directory after confirmation. The session transcript retains the conversation.

If the user requested bare Pi first and later supplies instructions, use `hc wait <terminal>` and inspect readiness before one `hc send <terminal> "$message"`. Wait/status does not prove delivery or completion. Do not retry an uncertain launch/send, run a recovery shell command or start another copy without first establishing the actual effect.
