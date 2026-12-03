# Engineering references

Shared reasoning for the flat stage skills, not an independently discoverable skill or workflow:

- [Code changes](code-changes.md): caller-to-consumer reasoning, necessity and scope boundaries.
- [Codebase design](codebase-design.md): ownership, caller contracts and consequential structural choices.
- [Tests](tests.md): scenarios, assertions and retained regression protection.
- [Mocking](mocking.md): substituted boundaries and evidence limits.
- [Observability](observability.md): outcome-based reporting, signal choice, severity and actionable health monitors.

## Adopt

Copy this whole directory beside the consuming stage directories, preserving relative paths. It intentionally has no `SKILL.md`; do not register it as an entry point. Stage skills link directly to the references and specify when to read them; adopting the bundle does not require reading every document for every task.

For Pi or Antigravity, make the sibling bundle available alongside the selected skills using that harness's resource paths. Copying Markdown does not supply external tools, framework skills or project test infrastructure. Preserve existing files and local changes when updating; merge shared agent instructions selectively rather than replacing personal guidance.

There is no runtime, installer or manifest. Repository checks cover copied-resource discovery and local links, not fresh-agent behavior or Antigravity integration.

## Sources and adaptation

Design guidance draws on Matt Pocock's [Codebase Design](https://github.com/mattpocock/skills/blob/main/skills/engineering/codebase-design/SKILL.md), [Deepening](https://github.com/mattpocock/skills/blob/main/skills/engineering/codebase-design/DEEPENING.md), and [Design It Twice](https://github.com/mattpocock/skills/blob/main/skills/engineering/codebase-design/DESIGN-IT-TWICE.md). Tests and mocking adapt the existing shared testing policy and his supplied “Good and Bad Tests” and “When to Mock” excerpts.

Retains depth, locality, explicit contracts, alternative designs and behavior-focused verification as diagnostics—not mandatory terminology, adapter counts, blanket test deletion or automatic multi-agent design exercises. The adaptation allows coherent multi-assertion tests, persisted readback and meaningful internal tests; it does not impose blanket owned-code mocking bans or mandatory interface patterns.

Observability synthesizes Google's SRE guidance on [monitoring](https://sre.google/sre-book/monitoring-distributed-systems/), [SLO alerts](https://sre.google/workbook/alerting-on-slos/) and [data pipelines](https://sre.google/workbook/data-processing/), plus OpenTelemetry's [error recording](https://opentelemetry.io/docs/specs/semconv/general/recording-errors/) and [exception severity](https://opentelemetry.io/docs/specs/semconv/exceptions/exceptions-logs/) recommendations. The latter error-recording/severity guidance is Development material; the application defaults here are an adaptation, not universal vendor rules.

Datadog specifics follow [trace metrics](https://docs.datadoghq.com/tracing/metrics/metrics_namespace/), [OTel metric generation](https://docs.datadoghq.com/opentelemetry/integrations/trace_metrics/), [logs-derived metrics](https://docs.datadoghq.com/logs/log_configuration/logs_to_metrics/), [metric types](https://docs.datadoghq.com/metrics/types/) and [monitor configuration](https://docs.datadoghq.com/monitors/configuration/). These are rolling documents, not guarantees of a particular account's sampling, delivery or alert behavior.
