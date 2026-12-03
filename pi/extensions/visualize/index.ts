import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Text, truncateToWidth } from "@earendil-works/pi-tui";
import { examples } from "./examples.ts";
import { fallbackComponent, restoredSpec, VisualCard } from "./render.ts";
import { normalizeVisualSpec, parameters, toPlainText, type VisualDetails } from "./schema.ts";

export default function visualize(pi: ExtensionAPI) {
  pi.registerTool({
    name: "render_visual",
    label: "Visual",
    description: "Present supplied information as a native comparison, before/after change panel, or numeric bars/sparkline. Does not verify claims, fetch data, or perform represented actions. Other clients receive complete plain text.",
    parameters,
    promptSnippet: "Present an additive comparison, change panel, or numeric trend using supplied content",
    promptGuidelines: [
      "Use render_visual only when a rich view improves comprehension; prefer prose or a simple Markdown table when clearer.",
      "Keep one independently useful concise takeaway in assistant prose because /copy does not copy tool cards. Do not invent evidence or status.",
      "Omit unused optional fields; never send null. Supply meaningful text for required fields.",
      "Use inline Mermaid for relationships, workflows and sequences; keep tool JSON and terminal syntax out of authored documents.",
    ],
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
    async execute(_id, params, signal) {
      signal?.throwIfAborted();
      try {
        const spec = normalizeVisualSpec(params);
        return { content: [{ type: "text", text: toPlainText(spec) }], details: { version: 1, spec } satisfies VisualDetails };
      } catch (error) {
        return { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : "Invalid visual spec" }], details: undefined };
      }
    },
    renderCall(args, theme, context) {
      const kind = args?.card?.kind;
      const label = context.argsComplete && ["comparison", "change", "trend"].includes(kind) ? `render_visual · ${kind}` : "render_visual";
      return new Text(theme.fg("muted", label), 0, 0);
    },
    renderResult(result, options, theme, context) {
      if (context.isError || options.isPartial) return fallbackComponent(result.content);
      const spec = restoredSpec(result.details);
      if (!spec) return fallbackComponent(result.content);
      return new VisualCard(spec, theme, options.expanded, context.keyHint("app.tools.expand", "expand tool for all details"));
    },
  });

  pi.registerCommand("visuals", {
    description: "Preview synthetic native visual cards without a model call",
    async handler(_args, ctx) {
      if (ctx.mode !== "tui") { ctx.ui.notify("/visuals requires TUI mode; render_visual returns plain text in other modes", "warning"); return; }
      const selected = await ctx.ui.select("Synthetic visual examples", examples.map(spec => spec.title));
      const spec = examples.find(example => example.title === selected);
      if (!spec) return;
      await ctx.ui.custom<void>((tui, theme, keys, done) => {
        let expanded = false, offset = 0, maxOffset = 0;
        return {
          render(width) {
            const card = new VisualCard(spec, theme, expanded, keys.getKeys("app.tools.expand").join("/"));
            const lines = card.render(width);
            const height = Math.max(1, Math.floor(tui.terminal.rows * 0.8) - 2);
            maxOffset = Math.max(0, lines.length - height);
            offset = Math.min(offset, maxOffset);
            const hint = `${keys.getKeys("tui.select.cancel").join("/")} close · ${keys.getKeys("app.tools.expand").join("/")} expand${maxOffset ? ` · ↑↓ scroll ${offset + 1}/${maxOffset + 1}` : ""}`;
            return [...lines.slice(offset, offset + height), "", truncateToWidth(theme.fg("muted", hint), width)];
          },
          invalidate() {},
          handleInput(data) {
            if (keys.matches(data, "tui.select.cancel") || keys.matches(data, "tui.select.confirm")) { done(); return; }
            if (keys.matches(data, "app.tools.expand")) { expanded = !expanded; offset = 0; }
            else if (keys.matches(data, "tui.select.down")) offset = Math.min(maxOffset, offset + 1);
            else if (keys.matches(data, "tui.select.up")) offset = Math.max(0, offset - 1);
            tui.requestRender();
          },
        };
      }, { overlay: true, overlayOptions: { width: "85%", maxHeight: "85%", anchor: "center", margin: 1 } });
    },
  });
}
