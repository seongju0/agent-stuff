# Rails console sessions

Open a visible, numbered Herdr tab for a Cartwheel staging or production Rails
console. The five tools keep command approval, output filtering and cleanup in
one extension: `console_start`, `console_send`, `console_read`, `console_status`
and `console_close`.

## Prerequisites

- Pi's current extension API, `hc` (Herdr Core), the running Herdr app and
  `herdr-app` on PATH. The implementation was checked against Core 0.1.23.
- Pi running in a local Herdr terminal with a valid `HC_TERMINAL_ID` that appears
  exactly once in `herdr-app ls`. Remote spaces and ambiguous placement fail closed.
- Aptible CLI, authentication and permission for the selected Cartwheel app.
  The extension runs `aptible ssh --app …`, waits for Bash, sends
  `bin/rails console`, then validates the Rails prompt.
- An Anthropic-provider model for starting, sending, reading or checking status:
  console output can contain PHI. Closing an owned terminal does not read output.

## Safety and limits

- Only terminals created by this extension instance are owned. Existing named
  consoles are never adopted, including after a restart/reload. Recovery output
  includes exact terminal, parent, pane, tab and space IDs; unconfirmed placement
  is labelled as such.
- A `read` send skips approval unless the existing heuristic flags possible
  mutation/external calls. Writes and flagged reads require interactive approval
  of the exact Ruby text, including purpose and access label. The heuristic and
  raw-shell tool-call guard are not sandboxes; label access honestly.
- Each send is one `hc send`, unchanged and unsplit; Core owns paste, draft waits
  and Enter. There is no `--force`, chunk retry or automatic replay after an
  uncertain launch/send. Very large arguments can fail at the OS boundary; do not
  resend without inspecting the terminal. Commands with terminal control
  characters are rejected; newlines are allowed.
- Readiness uses bounded, read-only `hc attach --observe` streams. The first paint
  covers output already present; later bytes wake fresh `hc read` snapshots.
  Wakes during an in-flight read are retained. Stream bytes are not interpreted
  as readiness: actual Bash/numbered Rails prompts must match. No sleep or timed
  polling is used. Layout verification similarly uses `hc events` wakeups.
- Placement waits up to 15 seconds; Bash up to 90; Rails startup up to 120. Command
  completion defaults to 60 seconds (`timeoutSeconds`: 0–600). These deadlines
  bound event waits; an in-flight CLI snapshot can take up to the separate
  90-second CLI limit. That limit also bounds Core's draft handling; if delivery
  is interrupted, its effects are uncertain and are never replayed.
- The approved launch deliberately differs from the Herdr skill's direct
  `tab.new` placement recipe: `hc run --bg --parent … --name … --label
  herdr.space=…` supplies explicit child lifetime and identity. The app creates
  the visible tab without selecting it. The extension verifies its space/pane,
  names that exact tab, and disables the app's automatically enabled `keep`
  recovery before sending input. If placement, naming or recovery state cannot
  be verified, startup stops with recovery information. Core/app failures before
  recovery is disabled require manual inspection; no automatic repair is attempted.
- `console_close` and session shutdown kill/remove only owned terminal IDs, never
  a containing tab or space. The app may remove the now-empty adopted tab itself.
  Moving an owned console or enabling recovery blocks further input rather than
  silently retargeting it. Failed cleanup is reported for manual inspection.
- Output filtering and the 20,000-character response cap are retained. Diagnostic
  failures still use `/tmp/console-session-last-error.log`; CLI errors omit
  command text. No console transcript or ownership registry is persisted.

## Adopt manually

Do not overwrite a plain live directory or install while a session owns consoles.
Close those consoles using their existing owner first. Preserve the current live
extension outside Pi's extension-discovery directory, then create a symlink:

```sh
backup="$HOME/.pi/extension-backups/console-session-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$(dirname "$backup")"
mv "$HOME/.pi/agent/extensions/console-session" "$backup"
ln -s /absolute/path/to/agent-stuff/pi/extensions/console-session \
  "$HOME/.pi/agent/extensions/console-session"
```

Inspect existing paths first; do not run this over an existing symlink. If adopting
this change's separate subagent update, its live plain directory needs its own
backup and symlink to `pi/extensions/subagent` as well. This removes only the
retired research-worker launch restriction; all other subagent behavior stays.
Update the live extensions README's retired-backend warning and workplace
`on-call-shift/references/console.md` guidance to describe the adopted tools and
current approval rules. Those live files are not maintained by this repository.
Start a **fresh Pi process** after switching: imported `.mjs` helpers may remain
cached across `/reload`. Do not restart Herdr or Core for adoption.

## Checks

Run `npm test` from the repository root, or
`node pi/extensions/console-session/tests/test.mjs` for this extension. Tests use
the installed Pi loader (`PI_TEST_PACKAGE_ROOT` may select its package directory),
substitute all Core/app execution and observer streams, and redirect diagnostics
to temporary state. They never invoke Aptible, open service consoles or send real
data. The flow covers approval, PHI, ownership, prompt/read races, deadlines,
uncertain launches/sends without replay, and cleanup. Real service startup and
production behavior are not exercised by these tests.
