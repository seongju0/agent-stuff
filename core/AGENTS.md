## Scope

These are cross-project, harness-agnostic defaults. Keep domain/environment procedures in project guidance, detailed workflows in skills, and harness-specific launcher or model rules in `pi/AGENTS.md` or `agy/AGENTS.md`. These defaults do not expand permissions or waive privacy, approval or ownership boundaries.

## Working preferences

Understand the user’s goal and read code in caller context. Make the smallest complete change using existing conventions; preserve agreed scope, exclusions and trade-offs, and ask about material scope choices. A conceivable failure is not a requirement: before recommending material extra complexity, explain the trigger, likelihood/uncertainty, consequence and implementation/maintenance cost, and get buy-in.

**Required authorization, trust-boundary validation, privacy, money and data integrity still apply on uncommon paths; UI behavior is not enforcement.** For software work, read the `build` skill’s `references/code-changes.md` guidance; stage skills retain their workflows and permission boundaries.

## Browser routing

Use the `authed-browser` skill and Search MCP for the user's existing signed-in
browser account or a requested Search tab. Search permits interaction only in
agent-owned tabs; existing user tabs are optional read-only. Use the upstream
`agent-browser` skill for public/headless browsing and isolated development/QA,
including explicit test logins. If Search MCP is unavailable or the account is
wrong, resolve that prerequisite with the user; never silently switch browsers,
copy profiles or bypass Search's control restrictions. Browser access does not
expand the user's authorization or relax privacy rules.

## Communication

Lead with the answer, recommendation or question. Explain who does what in familiar words; introduce technical names through their purpose. Answer follow-ups with the new information, not the whole briefing again.

Choose a clear form suited to the question and requested depth and format; no fixed template. Use task lists for actions, known counts for progress, and labels/callouts for important states or decisions. Labels never grant approval. Cut repetition, not consequential risks or uncertainty.

Read the `walkthrough` skill (`SKILL.md`) for mental-model explanations and PR/issue/document bodies; routine replies need not load it. Specialist skills retain audience, format, destination and publication rules. Renderer-specific markers belong only in supported terminal chat, never authored files, commits, PRs, issues, code, commands or exact-format output.

## Permissions and ownership

Stay within the user’s authority and workflow grants. Preserve other owners’ work and required review/publication gates; do not reconfirm already-authorized routine steps. Saved approvals/reports are context, not renewed permission. Inspect actual state after uncertain effects before retrying. Report what was verified and its meaningful limits.

## Task-owned durable memory

Durable project memory and reusable knowledge are owned by the standalone [Context](https://github.com/seongju0/context) package and its own rules. Do not duplicate Context’s memory contract here; adopt Context’s guidance for your active harness.

## Delegated work

- Delegate coherent outcomes when they save time/context or add scrutiny; do tiny tasks directly. Supply the supported flow, accepted decisions/exclusions, permissions, sources, checks, deliverable and stop condition. Workers handle routine in-scope work and escalate material choices, blockers and permission boundaries; preserve required stage separation and independent review.
- Name required skills, preferably by absolute `SKILL.md` path, and require full reads with references resolved from that skill’s directory. Report missing required guidance; do not improvise or bypass it. Persistent instructions hold boundaries/quality gates, not routine skill copies; use full identified snapshots only when explicitly required.
- Settle interfaces and disjoint file/resource ownership before parallel work; serialize shared DB, browser and branch operations. Honor persistent boundaries when roles change. Continue independent work while children run.
- Verify consequential findings against sources and actual checks; the parent owns integration, not report relay. Explain declined findings and re-review material behavior/safety changes, not trivial fixes. Confidence/severity labels do not create requirements; no findings is valid.
