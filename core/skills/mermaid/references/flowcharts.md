# Flowcharts

Use a flowchart for connected components, a workflow or decisions. If order alone answers the question, a numbered list may be simpler.

## Small working form

```mermaid
flowchart TD
    R["Receive request"] --> V{"Valid?"}
    V -->|Yes| S["Save"]
    V -->|No| E["Return error"]
    S --> D["Return saved result"]
```

- Start with `flowchart TD` for a vertical layout; use `LR` when horizontal relationships are clearer and the destination has room.
- Keep identifiers separate from labels: `R["Receive request"]`. Reuse the same identifier for the same node, not the same short label for different owners.
- Use rectangles for steps and diamonds for decisions. Label outgoing decision edges with the actual conditions, including equality or exclusions when consequential.
- Quote labels containing punctuation instead of relying on the parser to distinguish text from syntax. Prefer simple plain text when rich labels are unsupported.
- Use one declaration or connection per line. Avoid semicolons as separators so literal punctuation cannot accidentally create another statement. Avoid bare reserved words such as `end` as identifiers; use descriptive IDs instead.

## Architecture drawing pattern

An architecture map can use ordinary flowchart nodes and labeled edges; it does not require a dedicated architecture grammar. For example, when the source establishes these operations:

```mermaid
flowchart TD
    API["API"] -->|publishes jobs| Q["Queue"]
    W["Worker"] -->|pulls jobs| Q
    W -->|writes results| DB["Store"]
```

Here edges point from the actor to the operation's target. They are not a chronological message sequence or a claim that the queue pushes jobs. Use consistent IDs/display names across related views. Add `subgraph` boundaries only when meaningful and supported; do not rely on node position, a database shape or color to establish ownership.

For a before/after architecture pair, keep comparable IDs and layout direction in separate blocks with explicit version headings in the surrounding text. Flowchart syntax itself does not identify old, new or proposed elements.

## Preserve the model

An arrow must describe an actual connection or transition, not merely an API capability. Name the relationship when its meaning is ambiguous. A branch that skips a write must not flow through that write; a failure after an effect must not imply the effect never happened.

Start without styling or subgraphs. Add a boundary only when it clarifies responsibility and the destination supports it. On overflow, shorten labels or split at meaningful boundaries, carrying shared node names and connections into both views; do not remove a branch to make it fit.

Syntax reference: [Mermaid flowcharts](https://mermaid.js.org/syntax/flowchart.html). Follow the active destination's support limits.
