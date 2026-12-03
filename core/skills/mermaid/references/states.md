# State diagrams

Use `stateDiagram-v2` when Mermaid has been chosen for a lifecycle and the destination supports it. This reference covers notation; walkthrough owns the lifecycle's domain meaning and completeness.

## Small working form

This hypothetical model starts in Draft. Valid submission saves and reaches Submitted; invalid submission reports an error and stays in Draft. The modeled lifecycle ends at Submitted.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Submitted: submit [valid] / save
    Draft --> Draft: submit [invalid] / report
    Submitted --> [*]
```

- Start with `stateDiagram-v2`; use short stable state IDs. For a separate display name, use `state "Display name" as ID` where supported.
- Write `Source --> Target: label` for a transition. Use a self-transition only when the model actually stays in the same state after that event.
- The label convention `event [guard] / effect` communicates the trigger, condition and important action. It is text, not an executable guard or effect. Preserve the meaning if shorter wording is needed.
- `[*] --> State` marks entry; `State --> [*]` marks the end of this modeled lifecycle. Use these only where appropriate to the model.
- Put one transition per line and keep labels simple. Avoid unquoted semicolons; entity, quote and line-break behavior depends on the destination.

## Richer states and fallback

Composite states, choices, parallel regions and notes require destination support; a basic state example is not evidence that every feature renders. Do not use nesting or a choice node merely to make a small model look formal.

Keep consequential events, guards and effects in visible labels or nearby prose. Do not put them only in an annotation unless the target is known to retain it: some renderers accept notes without displaying them, even without warnings.

For an unsupported destination or an actual rendering failure, retain requested source and explain with a transition table or explicitly labeled flowchart. Preserve the same states, guards and effects rather than turning the model into an unconditional happy-path workflow. For width handling, follow the main skill; do not install another renderer to claim native compatibility.

Syntax reference: [Mermaid state diagrams](https://mermaid.js.org/syntax/stateDiagram.html). Follow the destination's active support guidance.
