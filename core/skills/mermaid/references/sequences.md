# Sequences

Use a sequence diagram to show who exchanges messages and in what order. It does not establish delivery, atomicity or timing guarantees that the source behavior does not provide.

## Small working form

```mermaid
sequenceDiagram
    participant C as Caller
    participant S as Service
    C->>S: Save request
    alt Accepted
        S-->>C: Saved
    else Rejected
        S-->>C: Validation error
    end
```

- Declare participants in reading order with short IDs and meaningful display names.
- A message uses `sender->>receiver: Label`; a dashed response can use `receiver-->>sender: Result`. Arrow style is notation, not proof of synchronous transport or successful delivery.
- Use `alt` / `else` / `end` for mutually exclusive outcomes; `opt` / `end` for a genuinely optional block. Close every block. Do not flatten independent conditions into alternatives.
- Preserve ordering and effects when splitting scenarios. A return that acknowledges processing must not become evidence of a later notification's delivery.
- Use simple single-line message labels. Move long explanation to nearby prose, but keep consequential guards and outcomes identifiable in the diagram.

## Punctuation and renderer differences

Unquoted semicolons can split a message into separate statements. Prefer `Recheck, then save` over `Recheck; save` when the punctuation itself is not significant. Do not rewrite required literal text as an equivalent claim when it is not equivalent.

Standard Mermaid documents `#59;` for a literal semicolon. Entity support and quote handling vary in embedded renderers: use the destination's tested convention rather than assuming this escape or whole-label quotes will behave identically. A warning about a dropped statement is a loss of meaning, not cosmetic noise; keep the source readable until corrected.

For an actual failure, isolate the smallest message or control block that still reproduces it and distinguish parser warnings from width overflow. Fixing punctuation does not necessarily reduce rendered width. Do not use HTML line breaks or extra participants as a wrapping workaround unless the destination supports them and the result remains readable.

Syntax reference: [Mermaid sequences](https://mermaid.js.org/syntax/sequenceDiagram.html), especially entity codes. [WH-2099's sequence reference](https://github.com/WH-2099/mermaid-skill/blob/982d9035231312c527197501a882cf6c8f4394cc/.claude/skills/mermaid/references/sequenceDiagram.md) also documents the semicolon trap; it does not establish compatibility with every renderer.
