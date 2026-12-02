# agent-stuff

Opinionated portable skills, extensions, instructions, and more.

Use it as a reference, copy the parts that fit your workflow, or point your
harness config at the checkout. There is no installer or automatic sync.

## Layout

- [`core/`](core/) — Harness-agnostic skills ([`core/skills/`](core/skills/)) and base rules ([`core/AGENTS.md`](core/AGENTS.md)).
- [`pi/`](pi/) — Pi-specific extensions ([`pi/extensions/`](pi/extensions/)) and example preferences ([`pi/settings.base.json`](pi/settings.base.json)).

For another harness, start with a real feature: extract reusable logic into
`core/`, keep harness APIs in separate adapters, and add a directory such as
`agy/` only when implementing that adapter. Shared skill discovery does not make
Pi extensions portable. See [cross-harness development guidance](AGENTS.md#cross-harness-work).

[Context](https://github.com/seongju0/context) is an independent package for
durable project memory and reusable knowledge, not bundled in this catalog.
Follow its own adoption and update instructions for Pi and Antigravity.

## Use it

### Shared skills

Copy or symlink whole `core/skills/<skill>/` directories into
`~/.agents/skills/<skill>/`, preserving sibling skills and supporting files.
Keep linked source checkouts available.

Pi discovers this directory automatically. For Antigravity, register it once in
`~/.gemini/config/skills.json`, merging with any existing entries:

```json
{
  "entries": [
    { "path": "/absolute/path/to/your/.agents/skills" }
  ]
}
```

Use your actual absolute path; Antigravity does not expand `~` in this field.
Selectively merge [`core/AGENTS.md`](core/AGENTS.md) into your harness's personal
instructions rather than replacing existing rules.

### Pi-specific resources

Copy whole feature directories into the matching Pi resource directory:

- `pi/extensions/<feature>/` → `<agent-dir>/extensions/<feature>/`
- Required shared `pi/extensions/lib/` files → `<agent-dir>/extensions/lib/`

Use `~/.pi/agent/` (or `$PI_CODING_AGENT_DIR`) as `<agent-dir>` for personal
use, or `.pi/` for a project. Read each item's docs for dependencies and
preserve sibling paths and companion skills. External tools and accounts
are managed separately.

Compare existing files before copying. Merge any wanted preferences from
[`pi/settings.base.json`](pi/settings.base.json); do not replace your settings.

Load extensions in a new session or use `/reload` deliberately in an idle
session. To try one from this checkout, use `pi -e ./pi/extensions/task/index.ts`.

## Portable skills (`core/skills/`)

| Skill | Purpose |
| --- | --- |
| [agy-review](core/skills/agy-review/SKILL.md) | Launch an AGY reviewer in a requested Herdr location, with optional Context attachment and hc report-back |
| [checkout](core/skills/checkout/SKILL.md) | Cache and refresh repositories for inspection |
| [codebase-design](core/skills/codebase-design/SKILL.md) | Define boundaries, ownership and caller contracts |
| [deliver](core/skills/deliver/SKILL.md) | Implementation, independent review and draft PR |
| [draft-pr](core/skills/draft-pr/SKILL.md) | Create draft PRs and refine existing titles and descriptions |
| [herdr](core/skills/herdr/SKILL.md) | Select the current terminal environment and load Herdr's installed CLI guidance |
| [implement](core/skills/implement/SKILL.md) | Implement and verify a settled change |
| [peer-review](core/skills/peer-review/README.md) | Evaluate a PR using the shared review and pragmatic design standards |
| [pi-session](core/skills/pi-session/SKILL.md) | Open a fresh interactive Pi session in a requested pane, tab or space and hand off work/follow-ups |
| [plan](core/skills/plan/SKILL.md) | Produce a codebase-verified, implementation-ready plan |
| [research](core/skills/research/SKILL.md) | Gather primary-source evidence and preserve findings that can inform planning |
| [rex-lifecycle](core/skills/rex-lifecycle/SKILL.md) | Supplement upstream Rex with task-owned terminal cleanup and console/service retention rules |
| [review](core/skills/review/SKILL.md) | Review correctness, regressions and tests |
| [to-linear](core/skills/to-linear/SKILL.md) | Turn detailed plans into clear Linear projects, documents and scoped issues; keep shared decisions aligned |
| [walkthrough](core/skills/walkthrough/SKILL.md) | Explain behavior and architecture clearly, with shared illustrations and PR walkthrough guidance |
| [writing-skills](core/skills/writing-skills/SKILL.md) | Author focused skills |

Adopt `agy-review` by copying or symlinking its whole directory into the shared
skill root as above. It requires installed `agy`, Herdr Core's `hc`, the running
Herdr app and `herdr-app`, an identifiable caller pane, and the sibling `herdr/`
and `review/` skills with their documented dependencies. Optional project attachment requires
Context tools in both harnesses; this skill does not configure them or treat
AGY's `--project` as Context attachment. Invoke `/skill:agy-review <review target>`
in Pi, or explicitly request an AGY review session. It uses existing CLIs, not a
Pi extension, and leaves the requested interactive reviewer open for follow-up.
No script, installer, model override or permission bypass is bundled.

Adopt `pi-session` by copying or symlinking its whole directory into the shared
skill root together with sibling `herdr/`, including its `references/` directory.
It requires installed interactive Pi, Herdr Core's `hc`, and the running Herdr
app/`herdr-app`; workflow-specific skills and optional Context access remain
separate prerequisites. Use `/skill:pi-session <placement, worktree and task>`
or explicitly request a separate Pi session. It supports bare launch, an initial
handoff and later `hc send` instructions without adding another runtime/extension.

Both session skills use the shared Herdr placement guidance: new tabs/spaces
pass `focus:false` and explicit destination IDs, never focus-and-restore. The
installed split/keep API does not guarantee non-focusing panes; a pane request
with that constraint stops before launch for a placement/focus decision, unless
a newer installed API supports it. No app modification or silent fallback is
included. User-requested interactive sessions stay open for follow-up.

Adopt `herdr` and `rex-lifecycle` by copying or symlinking their whole directories
into the shared skill root, then selectively merge the short **Terminal routing**
section from `core/AGENTS.md` into each harness's personal guidance. `herdr` loads
version-matched guidance from `hc --skill` / `herdr-app --skill` for Herdr Core;
legacy Herdr is unsupported. It does not bundle those external apps/manuals.
The Rex branch requires the external Rex app/CLI and upstream `rex` skill plus
sibling `rex-lifecycle`, which adds ownership/cleanup guidance rather than another
command reference. Install external tools through their owners. Pi discovers the
shared root automatically; Antigravity needs the registration above and its own
routing instruction. These skills do not authorize agent launches or a sweep of
pre-existing terminals.

Adopt `research` by copying or symlinking its whole directory as described above; it is standalone, with no sibling-skill or Context runtime dependency. Research is optional before planning: both skills use an attached Context owner's research/design artifacts when available, otherwise unique temporary Markdown under `/tmp` when genuinely unattached—not repository notes by default.

`implement` replaces `build`. When adopting the rename, copy or link the whole
`implement/` directory and remove the old `build` discovery entry. Update any
local skill paths and stage instructions to use `implement`; no alias or automatic
migration is provided.

`plan`, `implement`, `review` and `deliver` read the shared
[`code-changes.md`](core/skills/implement/references/code-changes.md) reference for
caller/consumer reasoning, scope, necessity and practical use of engineering
principles. Keep the whole sibling `implement/` directory, which also owns the shared
[`testing.md`](core/skills/implement/references/testing.md) policy. Reading either
reference does not start Implement; stage workflows and permissions remain separate.

`peer-review` requires sibling `review`, `codebase-design`, `walkthrough` and
`implement/` (including both shared references), plus PR/source access. Reports
explain practical findings and draft action-first `[severity-fix]`/`[severity-nit]`
review comments, with separate `[flag]` questions and `[note]` context, without
posting them. Temporary source-only review worktrees and scoped local execution
use the external `qa-toolkit` skill plus project-native guidance; runtime setup
is not bundled. Walkthrough's `references/pr-walkthrough.md` guides chat-first
PR explanations without requiring a review.

`draft-pr` separates its PR workflow from shared
[`references/title-and-description.md`](core/skills/draft-pr/references/title-and-description.md)
writing guidance. Keep the whole directory and the sibling `walkthrough/`,
including its PR reference and illustration catalogue. A project-owned
`draft-pr/SKILL.md` can retain local preview, testing and publication procedures
while reading the same shared writing reference; remove competing prose rules
rather than fork it.

`to-linear` replaces `linear-issues`. Copy the whole `to-linear/` directory,
including its issue, project/milestone, document and alignment references, plus
sibling `walkthrough/`. Remove the old skill from discovery when deliberately
adopting the rename; this repository does not install or migrate it automatically.
Drafting can use supplied sources; live reads/writes require available Linear
tools and workspace access. Detailed agent plans stay detailed, while Linear
content is independently understandable and never points to local-only Context
or plan files. No synchronization service or Context runtime is bundled/required;
use the owning project's supported memory tools when available.

Browser automation uses the external upstream
[agent-browser](https://github.com/vercel-labs/agent-browser) CLI and its discovery
skill; neither is vendored here. Install them through the upstream instructions.
The CLI serves version-matched guidance:

```sh
agent-browser skills get core
agent-browser skills list
```

Default to headless automation without a personal profile. Personal signed-in
browser sessions require an explicit user request; keep account-specific profile
choices in local guidance, not this portable catalog. CLI-served guides are not
separate harness skill installations.

## Pi extensions (`pi/extensions/`)

| Extension | Purpose |
| --- | --- |
| [continue](pi/extensions/continue) | Idle-only continue shortcut |
| [move](pi/extensions/move/README.md) | Move a saved session to another directory |
| [no-sleep](pi/extensions/no-sleep) | Keep macOS awake during runs with `caffeinate` |
| [statusline](pi/extensions/statusline/README.md) | Git, model, context and cache footer; configurable loader |
| [reply-visuals](pi/extensions/reply-visuals/README.md) | Chat emphasis and status chips |
| [task](pi/extensions/task/README.md) | Standalone session-local task board (`task` / `/task`); requires sibling `extensions/lib/status-style.ts` |
| [view](pi/extensions/view/README.md) | Open paths in your editor; defaults to Zed |
| [web-search](pi/extensions/web-search/README.md) | Native Anthropic/OpenAI public search |
| [subagent](pi/extensions/subagent/README.md) | Parent-owned background workers and selected MCP capabilities |

The standalone `task/` extension keeps session-local task JSON separate from
Context; copying source does not migrate data. Subagents require sibling
`web-search` source unless callers explicitly use `web: false`. Optional
`contextArtifacts` additionally requires the external Context package (via
`CONTEXT_PACKAGE_DIR` or adjacent public adapter entries) and Node.js
26+/supported Pi 1.6.0; omitted grants have no Context dependency. See the
linked READMEs for required shared files and external tools.

Native `subagent` is the default for parent-owned coding, review and research.
Select terminal/session tools from the current environment using the shared
terminal-routing guidance and `herdr` or `rex`/`rex-lifecycle` skills; fresh
independent Pi sessions require an explicit request or required workflow.
The `pi-session` skill describes explicitly requested interactive launches through
existing native CLIs; it is not another launcher extension. External terminal-tool
installation and service management remain with their owners.
If the selected tool is unavailable, report the blocker rather than substituting
another terminal launcher.

## Updates

Compare with newer source and merge the changes you want. Preserve local
`move/config.json`, `statusline/loader.json`, settings and runtime data.
External skills, packages and tool-generated guidance use their owner's update
mechanism; this catalog does not provide a skill-updater command.

This repository was reorganized from `pi-setup` (`agent/extensions/`,
`agent/skills/`, `agent/AGENTS.md`, `agent/settings.base.json`) to `agent-stuff`
(`core/` and `pi/`). Persisted runtime paths under `~/.pi/agent/` and
`~/.local/state/pi-setup/` remain unchanged. Keep any checkout still referenced
by existing links or restore hooks until you deliberately update them.

## Development

Run `npm test` with Node.js 26+ and an existing Pi installation. Tests use
temporary state and no real service calls. External Context integration is
visibly skipped by default; opt in with
`CONTEXT_PACKAGE_DIR=/absolute/path/to/context npm test` to exercise its real
public core/Pi adapters with synthetic SQLite fixtures, both package-root
resolution and installed-style adjacent entries. No clone or network access is
performed. Set `PI_TEST_PACKAGE_ROOT` to select an existing Pi installation.
Context domain tests belong to the standalone repository. See [AGENTS.md](AGENTS.md).

[MIT license](LICENSE).
