# Mocking

Use this guidance alongside [Tests](tests.md) when planning, changing or auditing substituted collaborators; the active stage retains its workflow and permissions.

## Keep the claimed behavior real

Exercise real internal collaborators through the operation. Stub third-party HTTP, vendor SDKs and genuinely external effects rather than internal decisions, writers or orchestration whose correctness the scenario claims to establish.

For a meaningful stub, name the realistic wrong behavior that would still pass if it bypassed the claimed guarantee. Mock use alone does not make a test tautological; ownership alone does not forbid a substitute. An owned remote service may be an appropriate transport boundary, but substituting it does not prove its domain decisions or persistence.

Avoid copied implementations, vacuous records and negative assertions made inevitable by a stub. Give substitutes realistic responses and failures for the selected scenario.

## Use existing boundaries and infrastructure

Prefer project-native isolated integration fixtures when database, filesystem or other infrastructure semantics matter. A substitute that omits transactions, constraints or consequential effects cannot establish those guarantees. Use controlled clocks or randomness when needed for reliable scenarios.

Reuse existing seams and project conventions. A meaningful external-effect boundary can earn its place; do not mandate dependency injection, vendor SDK wrappers or adapters merely to make mocking easy. See [Codebase Design](codebase-design.md) for boundary choices.

## State what the evidence proves

A mocked external response can protect local request handling, orchestration and failure behavior; it does not establish real vendor acceptance, transport compatibility, remote behavior or cross-service persistence. Distinguish mocked regressions from actual integration evidence and name meaningful unverified boundaries.

Real integration checks still require scoped authorization and safe resource ownership. Tests do not grant permission to contact real services or use shared data; report an unavailable prerequisite rather than silently substituting an unsafe environment.
