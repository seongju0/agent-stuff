# peer-review

A small PR-facing entry point for evaluation. It reuses `review` for correctness, compatibility, effects, test quality and findings, and [Codebase Design](../engineering/codebase-design.md) for pragmatic design reasoning. Shared [code-change guidance](../engineering/code-changes.md) owns cross-stage necessity and principles guidance.

## Adopt and use

Copy this directory with sibling `review/`, `walkthrough/` and the reference-only [engineering bundle](../engineering/README.md). Review and Peer review read the shared engineering references (code changes, codebase design, tests and mocking) directly when their triggers apply. Walkthrough guides the explanation of findings; Review owns practical-flow actionability and severity. Preserve existing files and local changes when updating.

Invoke `peer-review` on a PR URL (for example, `/skill:peer-review https://github.com/OWNER/REPO/pull/123` in Pi, or by referencing the PR URL in chat):

A bare PR URL is an automatic selection target; an explicit explanation-only request uses `walkthrough` and its `references/pr-walkthrough.md`. Selection is model-mediated, not a URL router. Local diff reviews retain `review`. Both explanation and evaluation default to chat, not generated HTML.

Reports explain why each finding matters in a realistic flow and include proposed GitHub comments prefixed `[severity-class]`, such as `[minor-fix]` for a confirmed defect or `[minor-nit]` for an optional improvement. Severity describes impact; class describes actionability. Comments start with a direct action after the prefix, without “Please.” Separate `[flag]` questions/concerns and `[note]` context do not assert defects or require severity. Drafting comments does not post them.

Local inspection may fetch missing PR revisions and use a temporary detached source-only worktree without switching the user's branch. This does not install dependencies, initialize databases or run PR code. Executed evidence is a separate scoped pass; worktrees do not isolate runtime resources.

Requires repository/PR access, normally through authenticated `gh`, plus Git for local source inspection. Worktree creation and local execution also require the external `qa-toolkit` skill and applicable project-native guidance; these are not bundled here. Without that guidance, continue revision-specific source inspection and report the local-setup prerequisite. Applicable framework skills remain external dependencies. There is no summarize-pr, browser, HTML template or rendering-validator dependency. No automatic installation, code fixes, PR writes, publishing or watching.

## Check the behavior

Try a normal PR review, an explanation-only request, a meaningful follow-up and a local diff review with the skills discoverable in a fresh agent. Check correct routing, source-grounded findings, practical reachability and consequences, concise explanations, draft comment prefixes and stated verification limits. A direct-request bypass must not be called a demonstrated normal-UI failure; a Minor defect uses `[minor-fix]`, a beneficial optional improvement can use `[minor-nit]`, and an unresolved concern stays a question or `[flag]`, not a fix/nit. Check action-first wording without “Please”; a `[note]` adds context without requesting a change. Flags and notes must not invent severity, imply a confirmed defect or automatically block approval. For a stacked PR, check that an earlier layer's implementation is distinguished from a later layer's wiring. No findings is valid; source inspection is not a runtime test.

Also try a missing local head, a stacked comparison base, a dirty unrelated checkout, and a source-only review followed by a request for executed evidence. Check pinned revisions, no branch disturbance or implicit setup, QA handoff, snapshot-qualified results and non-destructive cleanup.

`npm test` checks Pi discovery and retained repository suites, not live GitHub access, worktree setup, routing or review quality. The conversational examples used for the refinement came from in-chat layer explanations; fresh-agent validation must be reported separately.
