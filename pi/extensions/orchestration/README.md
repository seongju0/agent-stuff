# Orchestration references for Pi

Keep logical manager, worker, assignment and report references across native session transitions, without launching or supervising anything. The optional [orchestrate skill](../../../core/skills/orchestrate/SKILL.md) owns the workflow and judgment; this separate extension owns structured relationships. Native Pi tools and Herdr still own sessions, processes, messages and results. Context owns enduring explanatory meaning, in its own database.

## Use

- `/orchestrate` opens a passive, paginated native selection of this session's managed relationships. Inspect metadata or **Prepare skill prompt**. Preparation never sends a turn and asks before replacing a nonempty draft.
- `/orchestrate <mandate>` explicitly requests one expanded `/skill:orchestrate` turn while idle. It does not queue behind a busy run or create a relationship. Pi's dispatch returns no delivery receipt; asynchronous failures go through its extension error channel. Do not automatically replay uncertain sends.
- Natural-language and direct skill invocation remain supported. The command is not mandatory activation.
- The sequential `orchestration` tool provides `list`, `get`, `create`, `transfer`, `update_binding`, `upsert_worker`, `upsert_assignment`, `record_report` and `review_report`. Use its closed action schemas for exact fields. `list` is keyset-paged; `get` pages one section (`summary`, `workers`, `assignments`, `reports`, `history`). Positive offsets require the first page's revision; `cursor_reset` means restart.

First send a conversation message in a saved native session. `create` derives the manager from the current durable session header, then requires native human confirmation naming the title, explicit optional Context project and current session. No caller can supply the actor or approval. Every existing-record mutation requires `relationshipId` and `expectedRevision` and checks ownership inside the transaction. Memory-only and not-yet-flushed sessions can read, but cannot mutate.

A replacement manager explicitly calls `transfer`, naming the expected former manager ID/file and revision plus a reason. Human confirmation and an atomic transaction change only logical management. A same-ID file relocation instead requires `update_binding` with `expectedSessionFile` and human confirmation. A fork, `/new`, or fork-based `/move` inherits no role. Closing is final: history remains readable, but all later writes and transfers fail.

## What the records mean

| Record | Meaning and limits |
| --- | --- |
| Relationship | Fixed optional Context project association, current manager ID and canonical file, revision and manager generation. The file guards against silent same-ID adoption; it is not cryptographic identity or a runtime lease. |
| Worker | Stable logical ID, reserved name, active/retired reference state and a typed optional Pi/native-child/external binding. Rebinding increments its version, not native ownership. |
| Assignment | Immutable original issuer, generation, worker binding snapshot/version, optional project override and initial return hint; editable title, reference status, current return hint and paired native task reference. No mirrored execution state or native DAG. |
| Report reference | Immutable native run, qualified journal entry, path+supplied SHA-256, pinned Context document, or credential-free URI+revision. Deduplication uses typed source identity; changed payload under the same identity is a conflict, not an overwrite. |
| Review | First manager body-read assertion and disposition/note. Acceptance requires that assertion; neither verifies a body, completes a native task nor means Context was reconciled. |

Paths and terminal addresses are explicit reference hints, never discovered processes. The extension never reads report targets, computes their hashes, fetches URLs, copies bodies or attaches/writes Context. A hash or pin does not preserve a deleted file or guarantee historical availability. The manager must read substantive evidence and separately reconcile consequential understanding with each Context owner. Native original-parent child provenance stays unchanged after transfer.

A hidden `before_agent_start` message contains only bounded current role references and a references-not-authority disclaimer. It consults the existing store each turn, dedupes the effective compacted context, and supersedes stale/copied roles with empty or unavailable state. It does not detect mandates, intercept reports, start turns or maintain a journal registry.

## Adoption and prerequisites

Requires Node >=26 with `node:sqlite` `DatabaseSync`, and public Pi 1.8.0 extension/session/discovery APIs. Unsupported capabilities fail rather than use private RPC inspectors. No extra package, server or Context runtime dependency.

Copy this **whole directory** into your trusted Pi extension directory, or add its `index.ts` to your existing extension paths. Merge that choice with your configuration; do not replace settings. Adopt the orchestrate skill and its linked sibling guidance through the skill catalog separately. Restart/reload only when you intend to activate the change. This repository does not install or reload it automatically.

Canonical storage is `<realpath(getAgentDir())>/orchestration/relationships.sqlite`, separate from Context and independent of cwd. Only confirmed explicit create initializes a missing/empty store; passive reads do not create directories, schema or a database. The extension creates its directory/file with 0700/0600 where supported, without changing the process umask or existing resource modes. Connections close after each short operation; SQLite uses immediate write transactions, DELETE rollback journaling, FULL synchronous writes, foreign keys and zero busy timeout.

## Failures and readback

- `store_busy`: another writer holds the lock; no wait/retry supervisor. Read current state before a fresh explicit attempt.
- `not_owner`, `locator_mismatch`, `revision_conflict`, `owner_mismatch`: inspect current ownership/revision rather than reuse stale instructions. Same-ID/same-file concurrent processes remain indistinguishable; revision checks prevent lost updates, not shared execution.
- Wrong markers/schema/malformed stored rows fail closed. No migration, import, reset or automatic repair. Missing store is empty for list, not found for get; an existing broken/empty store is unavailable, not an empty roster.
- Cancelled, aborted or stale confirmation has no mutation effects. A completed commit is not reported as cancelled afterward. Delivery uncertainty requires readback, never blind replay.
- Inputs are capped at 64 KiB, individual records at 16 KiB, pages at 32 KiB and pointers at 4 KiB. Page continuation reflects emitted rows; concurrent creation has no global snapshot guarantee.

No scheduler, polling, reconnect, automatic adoption/relaunch, report rerouting, worker-survival guarantee, permission ledger, status synchronization or publication is included. Reference status never grants authority.

## Checks

`PI_TEST_PACKAGE_ROOT=/path/to/pi-coding-agent node pi/extensions/orchestration/tests/test.mjs` runs scratch SQLite and actual SDK caller/lifecycle scenarios. `npm test` also checks copied catalog discovery. UI and model transport are synthetic; providers, MCP, user stores and managed-worker trials are not exercised. Tests are not a permission or report-quality proof.
