# Antigravity (`agy`)

Adoption notes and optional Antigravity-specific configuration for `agent-stuff`.

## Shared skills

Register `core/skills/` in your global Antigravity config (`~/.gemini/config/skills.json`)—or merge the entry from [`skills.example.json`](skills.example.json) into an existing `skills.json`:

```json
{
  "entries": [
    {
      "path": "~/Mine/agent-stuff/core/skills"
    }
  ]
}
```

Alternatively, copy whole skill directories from `core/skills/` into `~/.gemini/config/skills/` (preserving sibling directories such as `build/`, `walkthrough/`, `review/`, `codebase-design/`, `draft-pr/` and `peer-review/`).

## Rules

Selectively merge sections from [`../core/AGENTS.md`](../core/AGENTS.md) and [`AGENTS.md`](AGENTS.md) into your Antigravity global rules (`~/.gemini/GEMINI.md` or `~/.gemini/config/rules/`). Do not replace existing personal or workplace rules.

## Standalone plugins

Durable project memory ([Context](https://github.com/seongju0/context)) lives in its own repository and is loaded as an Antigravity plugin independently of `agent-stuff`.
