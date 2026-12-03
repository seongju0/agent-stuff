# Developing agent-stuff

This repository holds portable skills and guidance in `core/`, and Pi-specific
integrations and preferences in `pi/`. Add another harness directory only for
actual harness-specific functionality. Installed harness files, sessions,
credentials and workplace additions are not development targets.
`core/AGENTS.md` is consumer guidance to selectively integrate into an existing
file, not a replacement to install.

- Edit reusable source in this repository, not live agent directories.
- Keep the root README to a concise description and linked inventory. Put
  adoption details, dependencies and prerequisites in the owning skill or feature
  documentation rather than repeating them in the catalog.
- Keep documentation clear and concise. READMEs should cover purpose, use and
  important limits; link to code or focused references instead of repeating
  implementation details. Preserve consequential prerequisites and caveats.
- Keep standalone stateful tools (such as `context`) in their own repositories;
  reference rather than vendor them.
- No installer, resource manifest, registry, provisioning or automatic migration.
  External apps, tools, packages and upstream skills stay with their owners.
- Preserve existing tool names, persisted-state paths and runtime behavior.
  Feature scripts are runtime code, not obsolete installation machinery.
- Never copy credentials, MCP configuration, workplace policy or runtime data.
- Treat settings as optional examples to merge, not defaults to enforce. Preserve
  user configuration when describing adoption or updates.
- Run `npm test`. Tests use temporary state and no real service calls.
- Do not install locally, reload/restart Pi, Antigravity or terminal services, or publish
  without authority.
- Prefer the smallest complete change; no unrelated refactors or new frameworks.

## Cross-harness work

- Start with a concrete feature and read the target harness's current APIs and
  guidance before choosing an integration approach.
- Extract only genuinely reusable logic or instructions into `core/`. Keep Pi
  registration, UI and lifecycle code under `pi/`; add an `agy/` adapter when
  implementing Antigravity support. Do not create empty scaffolding or a generic
  adapter framework in advance.
- Preserve existing Pi behavior, verify each supported harness's flow, and
  document the feature's copy/register steps, dependencies and checks. Sharing
  skill files alone does not port an extension or supply its tools.

See `README.md` for the inventory.
