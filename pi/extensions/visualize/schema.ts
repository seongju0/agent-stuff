import { Buffer } from "node:buffer";
import { StringEnum } from "@earendil-works/pi-ai";
import { Type, type Static } from "typebox";
import { Value } from "typebox/value";

const text = (maxLength: number) => Type.String({ minLength: 1, maxLength });
const closed = { additionalProperties: false };
export const parameters = Type.Object({
  title: text(120),
  takeaway: text(500),
  card: Type.Union([
    Type.Object({
      kind: StringEnum(["comparison"] as const),
      options: Type.Array(text(80), { minItems: 2, maxItems: 4 }),
      rows: Type.Array(Type.Object({ criterion: text(120), values: Type.Array(text(600), { minItems: 2, maxItems: 4 }) }, closed), { minItems: 1, maxItems: 12 }),
    }, closed),
    Type.Object({
      kind: StringEnum(["change"] as const),
      areas: Type.Array(Type.Object({
        label: text(120), before: text(600), after: text(600), impact: Type.Optional(text(600)),
        references: Type.Optional(Type.Array(text(200), { maxItems: 3 })),
      }, closed), { minItems: 1, maxItems: 8 }),
    }, closed),
    Type.Object({
      kind: StringEnum(["trend"] as const), style: StringEnum(["bars", "sparkline"] as const), unit: text(40),
      data: Type.Array(Type.Object({ label: text(80), value: Type.Number() }, closed), { minItems: 1, maxItems: 32 }),
    }, closed),
  ]),
}, closed);

export type VisualSpec = Static<typeof parameters>;
export type VisualDetails = { version: 1; spec: VisualSpec };
const controls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;

function cleanText(value: string, field: string, multiline = false): string {
  const normalized = value.replace(/\r\n?/g, "\n").replace(/\t/g, " ");
  if (!normalized.trim()) throw new Error(`${field} must not be blank`);
  if (controls.test(normalized)) throw new Error(`${field} contains terminal control characters`);
  if (!multiline && normalized.includes("\n")) throw new Error(`${field} must be single-line`);
  if (multiline && normalized.split("\n").length > 12) throw new Error(`${field} exceeds 12 lines`);
  return normalized;
}

/** Strict structural validation, then semantic normalization. Never coerces types or mutates input. */
export function normalizeVisualSpec(input: unknown): VisualSpec {
  if (!Value.Check(parameters, input)) {
    const first = Value.Errors(parameters, input)[0];
    throw new Error(`Invalid visual spec: ${first?.message ?? "expected title, takeaway and a valid comparison, change or trend card"}`);
  }
  const spec = structuredClone(input);
  spec.title = cleanText(spec.title, "title");
  spec.takeaway = cleanText(spec.takeaway, "takeaway");
  const card = spec.card;
  if (card.kind === "comparison") {
    card.options = card.options.map((label, i) => cleanText(label, `options[${i}]`));
    for (const [i, row] of card.rows.entries()) {
      row.criterion = cleanText(row.criterion, `rows[${i}].criterion`);
      if (row.values.length !== card.options.length) throw new Error(`rows[${i}].values must match the ${card.options.length} options`);
      row.values = row.values.map((cell, j) => cleanText(cell, `rows[${i}].values[${j}]`, true));
    }
  } else if (card.kind === "change") {
    for (const [i, area] of card.areas.entries()) {
      area.label = cleanText(area.label, `areas[${i}].label`);
      area.before = cleanText(area.before, `areas[${i}].before`, true);
      area.after = cleanText(area.after, `areas[${i}].after`, true);
      if (area.impact !== undefined) area.impact = cleanText(area.impact, `areas[${i}].impact`, true);
      if (area.references?.length) area.references = area.references.map((ref, j) => cleanText(ref, `areas[${i}].references[${j}]`));
      else delete area.references;
    }
  } else {
    card.unit = cleanText(card.unit, "unit");
    if (card.style === "sparkline" && card.data.length < 2) throw new Error("sparkline requires at least 2 points");
    for (const [i, point] of card.data.entries()) {
      point.label = cleanText(point.label, `data[${i}].label`);
      if (!Number.isFinite(point.value)) throw new Error(`data[${i}].value must be finite`);
      if (card.style === "bars" && point.value < 0) throw new Error("bars require nonnegative values; use a sparkline for signed values");
    }
  }
  if (Buffer.byteLength(JSON.stringify(spec), "utf8") > 16384) throw new Error("Visual spec exceeds 16384 UTF-8 bytes; use fewer or shorter items");
  const fallback = toPlainText(spec);
  if (Buffer.byteLength(fallback, "utf8") > 32768 || fallback.split("\n").length > 400) throw new Error("Visual text exceeds 32768 UTF-8 bytes or 400 lines; use fewer or shorter items");
  return spec;
}

/** Complete, deterministic text for non-TUI clients and historical renderer fallback. */
export function toPlainText(spec: VisualSpec): string {
  const lines = [spec.title, spec.takeaway];
  const card = spec.card;
  if (card.kind === "comparison") {
    for (const row of card.rows) {
      lines.push("", row.criterion);
      card.options.forEach((label, i) => lines.push(`${label}: ${row.values[i]}`));
    }
  } else if (card.kind === "change") {
    for (const area of card.areas) {
      lines.push("", area.label, `Before: ${area.before}`, `After: ${area.after}`);
      if (area.impact !== undefined) lines.push(`Impact: ${area.impact}`);
      if (area.references?.length) lines.push(`References: ${area.references.join("; ")}`);
    }
  } else {
    lines.push("", `${card.style} · ${card.data.length} points · ${card.unit}`);
    for (const point of card.data) lines.push(`${point.label}: ${point.value} ${card.unit}`);
  }
  return lines.join("\n");
}
