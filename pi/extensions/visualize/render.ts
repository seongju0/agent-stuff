import type { Theme } from "@earendil-works/pi-coding-agent";
import { Text, stripTerminalSequences, truncateToWidth, visibleWidth, wrapTextWithAnsi, type Component } from "@earendil-works/pi-tui";
import { normalizeVisualSpec, type VisualSpec } from "./schema.ts";

/** Literal fallback: historical/untrusted content never supplies terminal styling. */
export function fallbackComponent(content: readonly { type: string; text?: string }[]): Component {
  const text = content.filter(block => block.type === "text" && typeof block.text === "string").map(block => block.text).join("\n");
  return new Text(stripTerminalSequences(text).replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, ""), 0, 0);
}

export function restoredSpec(details: unknown): VisualSpec | undefined {
  if (!details || typeof details !== "object" || !("version" in details) || details.version !== 1 || !("spec" in details)) return undefined;
  try { return normalizeVisualSpec(details.spec); } catch { return undefined; }
}

/** Reusable native text card. Pi owns its outer tool shell and padding. */
export class VisualCard implements Component {
  constructor(private spec: VisualSpec, private theme: Theme, private expanded = false, private expandHint = "expand tool for all details") {}

  invalidate(): void { /* No cached terminal lines or persisted ANSI. */ }

  render(width: number): readonly string[] {
    if (width < 1) return [""];
    const { spec, theme, expanded } = this;
    let hidden = false;
    const wrap = (text: string) => wrapTextWithAnsi(text, width).map(line => truncateToWidth(line, width));
    const preview = (text: string, columns: number) => {
      const lines = wrapTextWithAnsi(text, columns).map(line => truncateToWidth(line, columns));
      if (expanded || lines.length <= 2) return lines;
      hidden = true;
      return [lines[0], truncateToWidth(lines[1], Math.max(0, columns - 1), "") + "…"];
    };
    const label = (text: string) => wrap(theme.fg("accent", text));
    const paragraph = (text: string) => preview(text, width);
    const columns = (cells: string[], widths: number[], heading = false) => {
      const parts = cells.map((cell, i) => preview(cell, widths[i]));
      const lines: string[] = [];
      for (let row = 0; row < Math.max(...parts.map(part => part.length)); row++) {
        lines.push(parts.map((part, i) => {
          const cell = part[row] ?? "";
          return (heading ? theme.fg("accent", cell) : cell) + " ".repeat(Math.max(0, widths[i] - visibleWidth(cell)));
        }).join(theme.fg("dim", " │ ")));
      }
      return lines;
    };
    const lines = [...wrap(theme.fg("toolTitle", theme.bold(spec.title))), ...wrap(spec.takeaway), theme.fg("dim", "─".repeat(width))];
    const card = spec.card;
    if (card.kind === "comparison") {
      const rows = expanded ? card.rows : card.rows.slice(0, 6);
      const count = card.options.length;
      const matrix = width >= 12 + count * 18 + count * 3;
      let widths: number[] = [];
      if (matrix) {
        const criterionWidth = Math.min(24, Math.max(12, Math.floor(width / (count + 1))), width - count * 21);
        const remaining = width - criterionWidth - count * 3;
        widths = [criterionWidth, ...card.options.map((_, i) => Math.floor(remaining / count) + (i < remaining % count ? 1 : 0))];
        lines.push(...columns(["Criterion", ...card.options], widths, true));
        lines.push(theme.fg("dim", "─".repeat(width)));
      }
      for (const row of rows) {
        if (matrix) lines.push(...columns([row.criterion, ...row.values], widths));
        else {
          lines.push(...label(row.criterion));
          card.options.forEach((option, i) => lines.push(...paragraph(`${option}: ${row.values[i]}`)));
        }
        lines.push("");
      }
      if (rows.length < card.rows.length) { hidden = true; lines.push(...wrap(`${rows.length} of ${card.rows.length} criteria shown`)); }
    } else if (card.kind === "change") {
      const areas = expanded ? card.areas : card.areas.slice(0, 3);
      for (const area of areas) {
        lines.push(...label(area.label));
        if (width >= 39) {
          const left = Math.floor((width - 3) / 2);
          lines.push(...columns(["Before", "After"], [left, width - 3 - left], true));
          lines.push(...columns([area.before, area.after], [left, width - 3 - left]));
        } else lines.push(...paragraph(`Before: ${area.before}`), ...paragraph(`After: ${area.after}`));
        if (area.impact !== undefined) lines.push(...paragraph(`Impact: ${area.impact}`));
        if (area.references?.length) lines.push(...paragraph(`References: ${area.references.join("; ")}`));
        lines.push("");
      }
      if (areas.length < card.areas.length) { hidden = true; lines.push(...wrap(`${areas.length} of ${card.areas.length} areas shown`)); }
    } else {
      const values = card.data.map(point => point.value);
      const min = Math.min(...values), max = Math.max(...values);
      lines.push(...wrap(`${card.data.length} points · ${card.unit} · min ${min} · max ${max}`));
      if (card.style === "bars") {
        const points = expanded ? card.data : card.data.slice(0, 8);
        for (const point of points) {
          lines.push(...paragraph(`${point.label}: ${point.value} ${card.unit}`));
          if (width >= 8 && point.value > 0) lines.push(theme.fg("accent", "█".repeat(Math.max(1, Math.floor((point.value / max) * width)))));
        }
        if (points.length < card.data.length) { hidden = true; lines.push(...wrap(`${points.length} of ${card.data.length} points shown`)); }
      } else {
        const fits = card.data.length <= width;
        if (fits) {
          // Normalize before subtraction so signed finite extremes cannot overflow the range.
          const magnitude = Math.max(Math.abs(min), Math.abs(max), Number.MIN_VALUE);
          const low = min / magnitude, range = max / magnitude - low;
          const glyphs = "▁▂▃▄▅▆▇█";
          lines.push(theme.fg("accent", values.map(value => glyphs[range === 0 ? 0 : Math.max(0, Math.min(7, Math.round(((value / magnitude - low) / range) * 7)))]).join("")));
          lines.push(...wrap(`${card.data[0].label} → ${card.data[card.data.length - 1].label} (supplied order)`));
        }
        if (expanded || !fits) for (const point of card.data) lines.push(...wrap(`${point.label}: ${point.value} ${card.unit}`));
        else hidden = true;
      }
    }
    while (lines.at(-1) === "") lines.pop();
    if (hidden) lines.push(...wrap(theme.fg("muted", `More detail · ${this.expandHint}`)));
    return lines;
  }
}
