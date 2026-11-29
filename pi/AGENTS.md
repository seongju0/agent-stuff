## Pi delegated work

- Default to the native `subagent` extension for parent-owned coding, review and research. Use a new Herdr agent only on explicit request or a required workflow. A new worktree, generic delegation request, Herdr availability or `HC_TERMINAL_ID` is not an exception. This overrides `herdr-core`’s launcher preference; do not load it solely to delegate. Use `hc` separately for terminals, servers and existing-agent coordination. Follow a required workflow’s fallback if its launcher is unavailable.
- Put task context in `message` and task-specific boundaries/quality gates in `instructions`.
- For a user-requested fresh parent session, use the Pi `handoff` skill (`herdr_new_session`) with a brief requiring the new session to read/follow the active workflow; do not start another session merely because a workflow was invoked.

## Pi `deliver` stage model defaults

These preferences apply only to children launched by `deliver`—not the parent session or direct `/skill:…` invocations. They are instructions to the parent, not automatic skill-based routing.

| Delegated stage | Default physical model |
| --- | --- |
| Plan | `anthropic/claude-opus-5-5` |
| Build and remediation | `openai/gpt-6.1-sol` |
| Review, including focused re-review | `anthropic/claude-opus-5-5` |
| Draft-pr, including publication corrections | Inherit the parent's current physical model |

Honor explicit user model overrides first. Otherwise resolve the table's model and pass its exact `provider/model` in the `subagent` spawn's `model` field. For `draft-pr` inheritance, explicitly pass the parent's current physical model rather than omitting `model`, so `--subagent-model` does not override that inheritance. Do not pass virtual-router aliases.

If the selected model is unavailable, report the affected launch as blocked rather than silently substituting another model. Model unavailability is not subagent-tool unavailability and does not trigger the parent-only fallback.

In Pi, the native `subagent` extension saves each child's complete final answer as the stage report and returns the result path to the parent after settlement. Do not require a duplicate summary file or ask the worker for that manager-owned path before settlement.
