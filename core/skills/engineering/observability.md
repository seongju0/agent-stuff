# Observability

Measure whether work delivers its promised outcome. Report failures where an owner decides what happens next. Alert when someone needs to act—not merely because an exception or an ERROR log exists.

Reuse project instrumentation and reporting owners. Add telemetry to answer an operational question, not to narrate every function. This guidance does not authorize new recovery behavior, vendor calls or monitor changes outside the active scope.

## Choose the signal by the question

- **Metrics:** aggregate health and trends—traffic, eligible failures, latency distributions, saturation, completion and freshness. Count attempts separately from logical operations; match error-rate numerators and denominators. For background work, age or missed deadlines can matter more than queue depth. Prefer existing measurements and bounded categories over bespoke metrics for every instance.
- **Traces:** follow operation timing, dependencies and failed subordinate work across meaningful boundaries. Reuse framework spans and propagate context through supported handoffs. Sampled trace search is not a complete outcome ledger or reliability denominator.
- **Structured logs/events:** explain consequential failures, decisions and recovery. Include a stable operation/event, outcome, safe failure category, recovery decision and approved correlation fields where useful. Not every success needs a log, and not every useful log needs an alert.

## Report at the owned outcome boundary

A useful boundary decides whether to fail a request, retry, defer work, choose a fallback or stop an operation. Catching an exception alone is not containment. Handle the condition or propagate it with safe causal information; avoid catch–log–rethrow chains.

Use the existing framework reporter when it captures the failure adequately. Add reporting when handling would hide a failure or the boundary adds meaningful diagnostic context. Record a propagated exception once rather than repeating its stack. Distinct dependency and end-to-end failures can justify separate telemetry when each adds a decision, consequence or owner. Marking a failed span is not another detailed exception report.

## Choose severity from this boundary's outcome

| Level | Default use |
| --- | --- |
| DEBUG/TRACE | Temporary diagnostic detail and routine attempt/retry information when needed. |
| INFO | A meaningful normal outcome, deliberate skip or expected business decision worth retaining. |
| WARN | Degraded or deferred work, or a consequential fallback, that merits attention. |
| ERROR | An unexpected failure prevents this boundary from fulfilling its operation, or a required invariant is broken. |
| FATAL/critical | A process-ending failure, where supported; independent availability evidence still matters. |

Expectedness comes from the operation's contract, not exception presence or HTTP range. A successful retry can leave the logical operation successful while an attempt failed. A fallback that breaks promised quality may still be degraded or failed. Exhausted client retries, deferred workflow recovery and terminal workflow failure are different outcomes; do not assign severity from retry count alone.

Severity is not paging priority. A WARN may require action; an ERROR need not page.

## Monitor promises and responses

A monitor should identify the condition, affected population, evaluation window, owner, investigation path and recovery meaning. Favor meaningful failure rates, SLO burn where an SLO exists, freshness or justified impending capacity/deadline failures over generic error-log counts. Rare critical failures can justify direct event alerts; do not hide them behind a universal minimum-volume filter.

A quiet error stream does not prove progress. Distinguish no failures, no demand and no telemetry. Use absence detection only when a signal or completion was expected; do not blanket zero-fill, carry forward values or enable no-data paging. Fit windows and thresholds to workload cadence and impact. "No new failures" does not prove earlier operations were repaired.

## Datadog: know which data the query measures

- **Logs-derived metrics** use the ingest stream, not only indexed logs. Index exclusion need not remove coverage; upstream filtering or drops do. Confirm generated datapoints: log-search matches alone do not establish metric coverage. Prefer a direct counter to bulky logs emitted solely to manufacture it, but reuse suitable structured events.
- **APM metrics and retained traces differ.** Metrics can be independent of trace-ingestion sampling while earlier application/OTel sampling still changes coverage. Identify where aggregation occurs; never assume all trace-derived metrics are unsampled. Understand count/rate and distribution semantics rather than summing displayed rates or averaging host percentiles blindly.

## Keep context safe and dimensions bounded

Use bounded operational categories as metric tags; keep approved high-cardinality correlation identifiers in logs/traces where needed. IDs and masking settings do not make arbitrary fields safe. Select safe causal details instead of dumping objects, payloads, credentials or raw exception chains.

Reduce duplicate logs and sample routine diagnostics where appropriate, but preserve required audit and critical health evidence through an explicitly suitable capture/retention path. Best-effort metrics and sampled traces are not durable audit ledgers.
