# Session tasks

Standalone session-local task board for Pi (`task` tool and `/task` TUI panel), decoupled from Context. Requires sibling `extensions/lib/status-style.ts`. No external tools, attached project, or Context database are required; preserve existing task records when updating source.

The `task` tool supports:

```ts
{ action: "create", subject: "Fix authentication", description: "Acceptance criteria…" }
{ action: "list" }
{ action: "get", id: "1" }
{ action: "update", id: "1", status: "in_progress" }
{ action: "update", id: "2", dependsOn: ["1"] }
```

Codemode returns `{ tasks, storage }`. Create, get and update return the affected task in `tasks[0]`; list returns all tasks. There is no root `result.id`. Native text displays the single affected task for create/get/update, not the codemode envelope. Get and update require an explicit `id`.

Statuses: `pending`, `in_progress`, `completed`, `failed`, `cancelled`. Only completed dependencies unblock a task. Setting `dependsOn` replaces the complete dependency list; `[]` clears it. Missing references, self-dependencies, and cycles are rejected. Tasks cannot start or complete while blocked.

## Storage

`<agent-dir>/tasks/sessions/<session-id>.json`, normally `~/.pi/agent/tasks/sessions/<session-id>.json`.

- Resume/reload restores the session's tasks; `/new` and `/fork` start empty.
- `/tree` does not rewind task state.
- `--no-session` uses memory only. Read-only operations do not create a task file.
- Writes use private temporary files and atomic replacement. Invalid files are reported, never silently reset.

## Cooperating native host

The optional version-1 native interface lets a cooperating host read/edit Tasks without a model turn. It requires `HERDR_CHAT_HOST=1`, a parent RPC context and a matching companion; missing counterparts remain unavailable. It does not install or configure a host.

`pi.task.native.request.v1` accepts closed `{v:1,id,sessionId,generation,domain:"task",action,input}` envelopes. IDs/generation are UUIDs; the captured session must match the active parent. The owner explicitly emits correlated `pi.task.native.reply.v1` records, not an event-emitter return value. Actions are `describe`, `list`, `get`, `dependencies`, `create`, `update`; no delete/execute. Inputs fit 128 KiB UTF-8 JSON before effects. Mutations use the existing schema, rules and file queue, capture ownership before awaiting, and return only `{taskId,updatedAt,revision}`.

Lists omit descriptions/dependency arrays. List/dependency pages contain at most 50 rows and 256 KiB JSON; `get` includes the full bounded description and first dependency page. Owner-issued cursors bind session, host generation, revision and position; changed revisions return `cursor_reset`. Dependency replacement still means the **complete** set: a host must finish same-revision pagination before ordinary dependency editing, or explicitly clear with `[]`. Native editors submit only changed fields and confirm cancellation before dispatch; the owner opens no nested dialog. A transport timeout after dispatch is not permission to replay a mutation—read back first.

Successful writes from native, tool and TUI callers emit `pi.task.native.changed.v1` with session ID and increasing revision. Notification failure cannot change committed success. Reads do not advance revision. Storage and ordinary tool/TUI result shapes remain unchanged.

## Check

```sh
npm test
# or directly:
node pi/extensions/task/tests/test.mjs
```
