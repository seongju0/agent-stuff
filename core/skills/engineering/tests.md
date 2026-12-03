# Tests

Use this guidance when planning, writing or reviewing tests. Reading it does not start a stage workflow; the active stage keeps its planning, audit and reporting duties. Honor explicit project checks and test constraints; surface conflicts rather than ignoring them.

**Maximize confidence per scenario, not test count.** Every changed test must protect a named behavior and catch a plausible regression that cheaper retained coverage misses. No new test is a valid outcome when retained coverage protects the change.

## Prove the caller's outcome

Exercise the entry point real callers use with realistic inputs. Assert returned results, persisted state/readback or consequential effects. Where a later consumer interprets changed output, prove the changed decision through that consumer, not just the new operation's success.

For substantial browser-facing workflows, prefer one representative existing Playwright/system scenario spanning navigation, actions and persisted outcome. Keep backend-only contracts and detailed permutations in focused integration tests; do not duplicate them across layers.

Name the realistic wrong behavior that would fail each scenario. Use independently known expectations, not a copy of the implementation's calculation. Describe the behavior, not internal wiring; avoid assertions tied to harmless refactoring. Several assertions may establish one coherent outcome. Persisted state, call ordering or counts may themselves be caller-visible contracts, not necessarily implementation details.

## Select distinct protection

Select representative success, meaningful failure and applicable authorization, transaction and retry scenarios. Distinguish supported actors, client types and versions where semantics differ. Preserve distinct rollback, security/privacy, partial-effect (including external effects), compatibility and wrong-actor protection.

Complex logic merits focused internal tests when they protect a distinct regression that caller-level scenarios do not adequately cover; purity is not the criterion. Use real inputs and outputs for necessary detailed permutations. There is no file-per-class requirement; coverage percentages, test-to-code ratios, convention alone and “new code needs tests” do not justify additions.

## Consolidate without losing coverage

Keep one owner per contract. Extend retained scenarios or add a few assertions before adding files, fixture-heavy setups, suites or shared harnesses. Do not repeat the same guarantee at every layer. Name retained or replacement coverage before consolidating or deleting tests; deletion is not automatic. Choose the smallest correction that retains distinct protection.

Do not test incidental observability. Logger calls/wording, metric names/tags and payload shapes need an explicit acceptance criterion or consequential consumer, such as an alert, security audit record or functional payload contract. Assert that contract in an existing real scenario rather than a mock-only shape matrix. An observability-only deliverable can qualify, but not every emitted field needs a test.

## Match verification to the claim

Replace repetitive local manual checks with repeatable caller-to-outcome coverage where reliable. Check substituted collaborators and evidence limits in [Mocking](mocking.md). Do not claim absolute confidence or skip necessary browser, integration or production-specific verification; report the remaining gap.
