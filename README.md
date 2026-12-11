# agent-stuff

Portable agent skills and guidance, plus Pi-specific extensions and example settings.

## Guidance

- [Development](AGENTS.md)
- [Shared agent instructions](core/AGENTS.md)
- [Shared engineering references](core/skills/engineering/README.md): code changes, design, tests, mocking and observability
- [Pi example settings](pi/settings.base.json)

## Skills

| Skill | Purpose |
| --- | --- |
| [agy-review](core/skills/agy-review/SKILL.md) | Obtain an AGY second opinion through Pi-owned ACP or an explicitly selected interactive route |
| [checkout](core/skills/checkout/SKILL.md) | Cache and refresh repositories for inspection |
| [deliver](core/skills/deliver/SKILL.md) | Implement, review and open a draft PR |
| [draft-pr](core/skills/draft-pr/SKILL.md) | Create draft PRs and refine titles and descriptions |
| [herdr](core/skills/herdr/SKILL.md) | Use Herdr Core for terminal and session work |
| [implement](core/skills/implement/SKILL.md) | Implement and verify an approved change |
| [mermaid](core/skills/mermaid/SKILL.md) | Author and repair chosen Mermaid diagrams |
| [orchestrate](core/skills/orchestrate/SKILL.md) | Coordinate explicitly designated managers and named interactive workstreams |
| [peer-review](core/skills/peer-review/README.md) | Review a pull request |
| [pi-session](core/skills/pi-session/SKILL.md) | Start an explicitly requested independent Pi session, tool-first with conditional manual routes |
| [plan](core/skills/plan/SKILL.md) | Produce a codebase-verified implementation plan |
| [research](core/skills/research/SKILL.md) | Gather and preserve sourced findings |
| [review](core/skills/review/SKILL.md) | Review code changes and tests |
| [to-linear](core/skills/to-linear/SKILL.md) | Turn plans into clear Linear projects and issues |
| [walkthrough](core/skills/walkthrough/SKILL.md) | Explain behavior, architecture and changes |
| [draft-skills](core/skills/draft-skills/SKILL.md) | Author and refine agent skills |

## Pi extensions

| Extension | Purpose |
| --- | --- |
| [agy-review](pi/extensions/agy-review/README.md) | Pi-owned ACP reviews with Context readiness; native AGY permission bypass by default |
| [console-session](pi/extensions/console-session/README.md) | Guarded Rails consoles in owned Herdr tabs |
| [continue](pi/extensions/continue) | Idle-only continue shortcut |
| [move](pi/extensions/move/README.md) | Move a saved session to another directory |
| [no-sleep](pi/extensions/no-sleep/README.md) | Keep macOS awake during runs |
| [orchestration](pi/extensions/orchestration/README.md) | Persistent logical manager, worker and report references |
| [pi-session](pi/extensions/pi-session/README.md) | Launch-only native Pi conversations with private file-grounded handoff |
| [statusline](pi/extensions/statusline/README.md) | Git, model, context and cache footer |
| [subagent](pi/extensions/subagent/README.md) | Parent-owned background workers |
| [task](pi/extensions/task/README.md) | Session-local task board |
| [view](pi/extensions/view/README.md) | Open paths in an editor |
| [visualize](pi/extensions/visualize/README.md) | Native comparison, change and numeric-trend cards |
| [web-search](pi/extensions/web-search/README.md) | Native Anthropic/OpenAI public search |

[Context](https://github.com/seongju0/context) is maintained separately.

[MIT license](LICENSE).
