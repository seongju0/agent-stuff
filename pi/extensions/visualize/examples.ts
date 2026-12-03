import type { VisualSpec } from "./schema.ts";

/** Synthetic teaching examples, never claims about the user's application. */
export const examples: VisualSpec[] = [
  {
    title: "Hypothetical delivery choices",
    takeaway: "A queue separates acceptance from completion; inline work keeps one caller path.",
    card: { kind: "comparison", options: ["Inline", "Queued"], rows: [
      { criterion: "Caller waits for", values: ["Work to finish", "Acceptance only"] },
      { criterion: "Failure handling", values: ["Caller handles the failure", "Worker records outcome and retry policy"] },
    ] },
  },
  {
    title: "Hypothetical ownership change",
    takeaway: "Completion moves to the lifecycle owner; delivery and retries stay with the sender.",
    card: { kind: "change", areas: [{
      label: "Completion", before: "Sender marks completion after delivery", after: "Lifecycle owner records completion",
      impact: "Callers must distinguish delivery from workflow completion", references: ["Illustration only; verify actual callers"],
    }] },
  },
  {
    title: "Hypothetical latency samples",
    takeaway: "These five illustrative samples range from 12 to 28 ms; they do not establish a performance trend.",
    card: { kind: "trend", style: "sparkline", unit: "ms", data: [
      { label: "A", value: 12 }, { label: "B", value: 20 }, { label: "C", value: 16 }, { label: "D", value: 28 }, { label: "E", value: 18 },
    ] },
  },
];
