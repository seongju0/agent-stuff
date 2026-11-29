# agent-stuff

Opinionated multi-harness agent setup for [Pi](https://pi.dev) and Antigravity
(`agy`): portable skills and instructions under `core/`, plus harness-specific
extensions, skills, instructions and preferences under `pi/` and `agy/`. Built
around explicit permissions, deliberate delegation and independent review.

Use it as a reference, copy the parts that fit your workflow, or point your
harness config at the checkout. There is no installer or automatic sync.

## Layout

- [`core/`](core/) — Harness-agnostic skills ([`core/skills/`](core/skills/)) and base rules ([`core/AGENTS.md`](core/AGENTS.md)).
- [`pi/`](pi/) — Pi-specific extensions ([`pi/extensions/`](pi/extensions/)), Pi-only skills ([`pi/skills/`](pi/skills/)), Pi rules ([`pi/AGENTS.md`](pi/AGENTS.md)) and example preferences ([`pi/settings.base.json`](pi/settings.base.json)).
- [`agy/`](agy/) — Antigravity adoption guide ([`agy/README.md`](agy/README.md)), `skills.json` example ([`agy/skills.example.json`](agy/skills.example.json)) and Antigravity rules ([`agy/AGENTS.md`](agy/AGENTS.md)).

[Context](https://github.com/seongju0/context) is an independent package for
durable project memory and reusable knowledge, not bundled in this catalog.
Follow its own adoption and update instructions for Pi and Antigravity.

## Use it

### Pi

Copy whole feature directories into the matching Pi resource directory:

- `core/skills/<skill>/` and `pi/skills/<skill>/` → `<agent-dir>/skills/<skill>/`
- `pi/extensions/<feature>/` → `<agent-dir>/extensions/<feature>/`
- Required shared `pi/extensions/lib/` files → `<agent-dir>/extensions/lib/`

Use `~/.pi/agent/` (or `$PI_CODING_AGENT_DIR`) as `<agent-dir>` for personal
use, or `.pi/` for a project. Read each item's docs for dependencies and
preserve sibling paths and companion skills. External tools and accounts
are managed separately.

Compare existing files before copying. Selectively merge sections from
[`core/AGENTS.md`](core/AGENTS.md), [`pi/AGENTS.md`](pi/AGENTS.md) and
preferences from [`pi/settings.base.json`](pi/settings.base.json); do not
replace your own instructions or settings.

Load extensions in a new session or use `/reload` deliberately in an idle
session. To try one from this checkout, use `pi -e ./pi/extensions/task/index.ts`.

### Antigravity (`agy`)

See [`agy/README.md`](agy/README.md): register `core/skills/` in
`~/.gemini/config/skills.json` (using [`agy/skills.example.json`](agy/skills.example.json)
as a reference) or copy whole skill directories into `~/.gemini/config/skills/`,
and selectively merge sections from [`core/AGENTS.md`](core/AGENTS.md) and
[`agy/AGENTS.md`](agy/AGENTS.md) into your Antigravity rules.

## Portable skills (`core/skills/`)

| Skill | Purpose |
| --- | --- |
| [authed-browser](core/skills/authed-browser/SKILL.md) | Guide existing signed-in browsing through Search MCP |
| [build](core/skills/build/SKILL.md) | Implement and verify a settled change |
| [checkout](core/skills/checkout/SKILL.md) | Cache and refresh repositories for inspection |
| [codebase-design](core/skills/codebase-design/SKILL.md) | Define boundaries, ownership and caller contracts |
| [deliver](core/skills/deliver/SKILL.md) | Implementation, independent review and draft PR |
| [draft-pr](core/skills/draft-pr/SKILL.md) | Create draft PRs and refine existing titles and descriptions |
| [linear-issues](core/skills/linear-issues/SKILL.md) | Write and organize issues and milestones |
| [peer-review](core/skills/peer-review/README.md) | Evaluate a PR using the shared review and pragmatic design standards |
| [plan](core/skills/plan/SKILL.md) | Produce a codebase-verified, build-ready implementation plan |
| [review](core/skills/review/SKILL.md) | Review correctness, regressions and tests |
| [walkthrough](core/skills/walkthrough/SKILL.md) | Explain behavior and architecture clearly, with shared illustrations and PR walkthrough guidance |
| [writing-skills](core/skills/writing-skills/SKILL.md) | Author focused skills |

`plan`, `build`, `review` and `deliver` read the shared
[`code-changes.md`](core/skills/build/references/code-changes.md) reference for
caller/consumer reasoning, scope, necessity and practical use of engineering
principles. Keep the whole sibling `build/` directory, which also owns the shared
[`testing.md`](core/skills/build/references/testing.md) policy. Reading either
reference does not start Build; stage workflows and permissions remain separate.

`peer-review` requires sibling `review`, `codebase-design`, `walkthrough` and
`build/` (including both shared references), plus PR/source access. Reports
explain practical findings and draft `[fix]`/`[nit]` review comments without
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

`authed-browser` requires the external [Search browser and upstream `search-mcp`](https://github.com/driceroland/Search#testing-it-without-closing-it),
Python 3, and coding-agent control enabled in Search. Obtain the bridge from its
upstream repository, keep it outside this catalog, and register it with your
harness's MCP client (for example, `pi mcp add search -- /absolute/path/to/search-mcp`
in Pi, or `mcp_config.json` in Antigravity). Allow at least 120 seconds for
Search's connection prompt (for example, set the server's `timeout` to `180`).
Existing user tabs are optional read-only; agents act in their own tabs.

### Obtain or update the Search MCP bridge manually

The bridge is a standalone Python script; do not copy it into `agent-stuff`.
This example pins the upstream revision used for the initial setup. Download to
a staging directory first, then inspect the script and license before installing:

```sh
revision=4dbc44ec9c64e454493a7fe66730c3b5d08d67c1
staging="$(mktemp -d)"
curl --fail --location "https://raw.githubusercontent.com/driceroland/Search/$revision/search-mcp" -o "$staging/search-mcp"
curl --fail --location "https://raw.githubusercontent.com/driceroland/Search/$revision/LICENSE" -o "$staging/LICENSE"
printf 'Review the downloads in %s before continuing.\n' "$staging"
```

After reviewing, in the same shell (stop if either download failed):

```sh
destination="$HOME/.local/share/search-mcp"
mkdir -p "$destination"
# For an update, preserve the previous bridge before replacing it.
if [ -f "$destination/search-mcp" ]; then
  cp -p "$destination/search-mcp" "$destination/search-mcp.previous"
fi
install -m 755 "$staging/search-mcp" "$destination/search-mcp"
install -m 644 "$staging/LICENSE" "$destination/LICENSE"
printf 'https://github.com/driceroland/Search\nCommit: %s\n' "$revision" > "$destination/UPSTREAM.txt"
```

## Pi extensions (`pi/extensions/`) and Pi-only skills (`pi/skills/`)

| Extension | Purpose |
| --- | --- |
| [continue](pi/extensions/continue) | Idle-only continue shortcut |
| [move](pi/extensions/move/README.md) | Move a saved session to another directory |
| [no-sleep](pi/extensions/no-sleep) | Keep macOS awake during runs with `caffeinate` |
| [statusline](pi/extensions/statusline/README.md) | Git, model, context and cache footer; configurable loader |
| [reply-visuals](pi/extensions/reply-visuals/README.md) | Chat emphasis and status chips |
| [task](pi/extensions/task/README.md) | Standalone session-local task board (`task` / `/task`); requires sibling `extensions/lib/status-style.ts` |
| [session-history](pi/extensions/session-history/README.md) | Search saved conversation history and read exact references |
| [usage](pi/extensions/usage/README.md) | Local token usage and cost estimates |
| [view](pi/extensions/view/README.md) | Open paths in your editor; defaults to Zed |
| [web-search](pi/extensions/web-search/README.md) | Native Anthropic/OpenAI public search |
| [rex-session](pi/extensions/rex-session/README.md) | Current Rex integration: independent Pi tabs, explicit research workers and session-bound reports |
| [subagent](pi/extensions/subagent/README.md) | Parent-owned background workers and selected MCP capabilities |

| Pi-only skill | Purpose |
| --- | --- |
| [handoff](pi/skills/handoff/SKILL.md) | Transfer work to an independent Pi session in Rex |

The standalone `task/` extension keeps session-local task JSON separate from
Context; copying source does not migrate data. Subagents require sibling
`web-search` source unless callers explicitly use `web: false`. Optional
`contextArtifacts` additionally requires the external Context package (via
`CONTEXT_PACKAGE_DIR` or adjacent public adapter entries) and Node.js
26+/supported Pi 1.6.0; omitted grants have no Context dependency. See the
linked READMEs for required shared files and external tools.

Native `subagent` is the default for parent-owned coding, review and research.
Use the external Rex app/CLI and upstream `rex` skill for terminal/session handling;
fresh independent Pi sessions require an explicit request or required workflow.
The `rex-session` extension requires interactive Pi inside an existing local Rex
session (`REX_BLOCK`), `rex` on PATH, and sibling `lib/models.ts` and
`lib/pi-invocation.ts`. Copy its whole directory and these shared files; external
Rex installation and service management remain with their owner. If Rex is
unavailable, report the blocker rather than substituting another terminal launcher.

`rex_new_session` supports independent handoffs. Explicit `rex_research_start`,
`rex_research_report` and `rex_research_guide` tools remain available without a
catalog research skill or skill prerequisite. Rex worker tabs persist after the
parent exits; report mailboxes belong to the original parent Pi conversation,
not a new or forked session.

## Updates

Compare with newer source and merge the changes you want. Preserve local
`move/config.json`, `statusline/loader.json`, settings and runtime data.
External skills, packages and tool-generated guidance use their owner's update
mechanism; this catalog does not provide a skill-updater command.

This repository was reorganized from `pi-setup` (`agent/extensions/`,
`agent/skills/`, `agent/AGENTS.md`, `agent/settings.base.json`) to `agent-stuff`
(`core/`, `pi/`, `agy/`). Persisted runtime paths under `~/.pi/agent/` and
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
