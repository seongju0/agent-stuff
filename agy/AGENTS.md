## Antigravity delegated work

- Use `invoke_subagent` for parent-owned coding, review and research stages (passing `Model: "pro"` or `"inherit"` as appropriate). When explicit model pinning across different providers is needed and the user has invoked `/swarm`, follow the active swarm workflow instead.
- Include the accepted flow, boundaries, quality gates, and exact absolute `SKILL.md` paths in the subagent's prompt.
- Subagent stage workers must return their complete report directly to the parent through the harness's subagent completion/messaging channel (not assume a Pi-style manager-saved transcript file).
- For a user-requested fresh independent session, use Antigravity's built-in `conversations` skill rather than Pi's Herdr `handoff` skill.
