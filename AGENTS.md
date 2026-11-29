# Developing agent-stuff

This repository holds portable agent skills and guidance (`core/`), plus
harness-specific extensions, plugins, skills, optional guidance and example
preferences for Pi (`pi/`) and Antigravity (`agy/`). Installed harness files,
sessions, credentials and workplace additions are not development targets.
`core/AGENTS.md`, `pi/AGENTS.md` and `agy/AGENTS.md` are consumer guidance to
selectively integrate into an existing file, not replacements to install.

- Edit reusable source under `core/`, `pi/` and `agy/`, not live agent directories.
- Keep the root README as the catalog. Document what to copy or register,
  repository-local dependencies and external prerequisites there and in relevant
  item READMEs.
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
- Do not install locally, reload/restart Pi, Antigravity or Herdr, or publish
  without authority.
- Prefer the smallest complete change; no unrelated refactors or new frameworks.

See `README.md` for the catalog and development commands.
