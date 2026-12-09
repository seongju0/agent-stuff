import { defineTool, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { start } from "./start.ts";

const text = () => Type.String({ minLength: 1 });
const optionalText = () => Type.Optional(text());
const choice = (values: string[]) => Type.String({ enum: values });
const parameters = Type.Object({
  cwd: optionalText(), name: optionalText(), model: optionalText(), thinking: optionalText(),
  task: optionalText(), permissions: optionalText(),
  context: Type.Optional(Type.Object({
    projectId: text(), sources: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 4096 }), { maxItems: 32 })),
  }, { additionalProperties: false })),
}, { additionalProperties: false });
const outputSchema = Type.Object({
  status: choice(["ready", "blocked", "uncertain"]), stage: text(), creation: choice(["no", "yes", "unknown"]), reason: text(), attemptId: text(),
  callerTerminal: optionalText(), spaceId: optionalText(), tabId: optionalText(), modPaneId: optionalText(), hostTerminal: optionalText(), hostPid: Type.Optional(Type.Integer({ minimum: 1 })),
  cwd: optionalText(), sessionFile: optionalText(), backendReady: Type.Boolean(),
  instructionDelivery: choice(["not_requested", "not_sent", "unknown", "observed"]),
  handoffPath: optionalText(), handoffRetained: Type.Boolean(), handoffRead: choice(["unverified", "not_requested"]), contextConfirmation: choice(["unverified", "not_requested"]),
}, { additionalProperties: false });

export default function (pi: ExtensionAPI) {
  // Registration/discovery has no filesystem, config, CLI or watcher effects.
  pi.registerTool(defineTool({
    name: "pi_session_start", label: "Start independent Pi session", executionMode: "sequential",
    description: "Open ONE fresh foreground native Pi chat in the caller's local Herdr space. Explicit independent-session requests only; normal delegation uses subagent. Optional task requires separate current permissions and is written privately, then referenced by one short instruction. Launch-only: ready/observed does not prove complete file read, Context attachment or task acceptance. Never automatically relaunch/resend on uncertain results. No TUI/no-focus backend.",
    promptSnippet: "Start an explicitly requested independent foreground Pi conversation with private file-grounded handoff",
    promptGuidelines: ["Use pi_session_start only for an explicitly requested fresh independent Pi session, not normal delegation (use subagent). Supply task/current permissions and existing Context references without transcript dumps. Do not retry uncertain creation or delivery automatically."],
    parameters, outputSchema,
    async execute(_id, params, signal, _update, ctx) {
      const result = await start(params, ctx, signal);
      return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], details: result, structuredContent: result, isError: result.status !== "ready" };
    },
  }));
}
