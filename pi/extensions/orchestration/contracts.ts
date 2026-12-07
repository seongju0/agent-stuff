import { Type, type Static, type TSchema } from "typebox";
import { Value } from "typebox/value";
import { isAbsolute } from "node:path";

export const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
export class OrchestrationError extends Error {
  constructor(public code: ErrorCode, message: string, public hints?: Record<string, unknown>) { super(message); }
}
export function fail(code: ErrorCode, message: string, hints?: Record<string, unknown>): never { throw new OrchestrationError(code, message, hints); }
const object = <T extends Record<string, any>>(fields: T) => Type.Object(fields, { additionalProperties: false });
export const uuid = Type.String({ pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$" });
export const nativeId = Type.String({ minLength: 1, maxLength: 1024, pattern: "^[a-zA-Z0-9](?:[a-zA-Z0-9._-]*[a-zA-Z0-9])?$" });
const opaque = Type.String({ minLength: 1, maxLength: 1024 });
const locator = Type.String({ minLength: 1, maxLength: 4096 });
const label = Type.String({ minLength: 1, maxLength: 300, pattern: "^[^\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]+$" });
const note = Type.String({ minLength: 1, maxLength: 1000 });
const integer = Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const positive = Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const optional = Type.Optional;
const nullable = <T extends TSchema>(schema: T) => Type.Union([schema, Type.Null()]);
const enums = <T extends string>(...values: T[]) => Type.Union(values.map(value => Type.Literal(value)));
export const bindingSchema = Type.Union([
  object({ kind: Type.Literal("pi_session"), piSessionId: nativeId, sessionFile: locator, terminalId: optional(opaque) }),
  object({ kind: Type.Literal("native_subagent"), parentSessionId: nativeId, childId: opaque, parentSessionFile: optional(locator), childSessionId: optional(nativeId), childSessionFile: optional(locator) }),
  object({ kind: Type.Literal("external"), system: opaque, externalId: opaque, terminalId: optional(opaque) }),
]);
export type Binding = Static<typeof bindingSchema>;
export const sourceSchema = Type.Union([
  object({ kind: Type.Literal("native_subagent_run"), parentSessionId: nativeId, childId: opaque, runId: opaque, resultPath: optional(locator) }),
  object({ kind: Type.Literal("pi_journal_entry"), sessionId: nativeId, sessionFile: locator, entryId: opaque }),
  object({ kind: Type.Literal("transport_file"), path: locator, sha256: Type.String({ pattern: "^[a-fA-F0-9]{64}$" }) }),
  object({ kind: Type.Literal("context_document"), projectId: uuid, artifactId: uuid, version: locator }),
  object({ kind: Type.Literal("external_ref"), uri: locator, revision: locator }),
]);
export type Source = Static<typeof sourceSchema>;
const existing = { relationshipId: uuid, expectedRevision: positive };
const taskPair = { nativeTaskSessionId: optional(nullable(nativeId)), nativeTaskId: optional(nullable(opaque)) };
export const parameters = Type.Union([
  object({ action: Type.Literal("list"), status: optional(enums("active", "closed")), mineOnly: optional(Type.Boolean()), afterId: optional(uuid), limit: optional(Type.Integer({ minimum: 1, maximum: 50 })) }),
  object({ action: Type.Literal("get"), relationshipId: uuid, section: optional(enums("summary", "workers", "assignments", "reports", "history")), offset: optional(integer), limit: optional(Type.Integer({ minimum: 1, maximum: 50 })), expectedRevision: optional(positive) }),
  object({ action: Type.Literal("create"), title: label, contextProjectId: optional(uuid), managerTerminalId: optional(opaque) }),
  object({ action: Type.Literal("transfer"), ...existing, expectedFromManagerSessionId: nativeId, expectedFromSessionFile: locator, reason: note, managerTerminalId: optional(opaque) }),
  object({ action: Type.Literal("update_binding"), ...existing, managerTerminalId: optional(nullable(opaque)), status: optional(Type.Literal("closed")), expectedSessionFile: optional(locator) }),
  object({ action: Type.Literal("upsert_worker"), ...existing, workerId: optional(uuid), name: optional(label), status: optional(enums("active", "retired")), binding: optional(nullable(bindingSchema)) }),
  object({ action: Type.Literal("upsert_assignment"), ...existing, assignmentId: optional(uuid), workerId: optional(uuid), title: optional(label), status: optional(enums("open", "closed")), contextProjectId: optional(nullable(uuid)), returnTerminalId: optional(nullable(opaque)), ...taskPair }),
  object({ action: Type.Literal("record_report"), ...existing, assignmentId: uuid, source: sourceSchema }),
  object({ action: Type.Literal("review_report"), ...existing, reportRefId: uuid, markBodyRead: optional(Type.Literal(true)), disposition: optional(enums("pending", "accepted", "rejected", "superseded")), note: optional(nullable(note)) }),
]);
export type Request = Static<typeof parameters>;
export const actorSchema = object({ sessionId: nativeId, sessionFile: locator });
export type Actor = Static<typeof actorSchema>;
const timestamp = Type.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$" });
export const relationshipSchema = object({ id: uuid, title: label, status: enums("active", "closed"), contextProjectId: nullable(uuid), managerSessionId: nativeId, managerSessionFile: locator, managerTerminalId: nullable(opaque), managerGeneration: positive, revision: positive, createdAt: timestamp, updatedAt: timestamp });
export type Relationship = Static<typeof relationshipSchema>;
export const workerSchema = object({ id: uuid, relationshipId: uuid, name: label, status: enums("active", "retired"), binding: nullable(bindingSchema), bindingVersion: integer, createdAt: timestamp, updatedAt: timestamp });
export type Worker = Static<typeof workerSchema>;
export const assignmentSchema = object({ id: uuid, relationshipId: uuid, workerId: uuid, title: label, status: enums("open", "closed"), contextProjectId: nullable(uuid), issuedBySessionId: nativeId, issuedByGeneration: positive, workerBindingVersion: integer, workerBindingSnapshot: nullable(bindingSchema), initialReturnTerminalId: nullable(opaque), currentReturnTerminalId: nullable(opaque), nativeTaskSessionId: nullable(nativeId), nativeTaskId: nullable(opaque), createdAt: timestamp, updatedAt: timestamp });
export type Assignment = Static<typeof assignmentSchema>;
export const reportSchema = object({ id: uuid, relationshipId: uuid, assignmentId: uuid, source: sourceSchema, sourceKind: enums("native_subagent_run", "pi_journal_entry", "transport_file", "context_document", "external_ref"), sourceKey: Type.String(), recordedBySessionId: nativeId, recordedAt: timestamp, bodyReadAssertedAt: nullable(timestamp), disposition: enums("pending", "accepted", "rejected", "superseded"), dispositionBySessionId: nullable(nativeId), dispositionAt: nullable(timestamp), dispositionNote: nullable(note) });
export type Report = Static<typeof reportSchema>;
export const historySchema = object({ id: uuid, relationshipId: uuid, generation: positive, event: enums("created", "transferred", "rebound"), sessionId: nativeId, sessionFile: locator, terminalId: nullable(opaque), previousSessionId: nullable(nativeId), previousSessionFile: nullable(locator), reason: nullable(note), recordedAt: timestamp });
export type History = Static<typeof historySchema>;

function inspectPaths(value: any): void {
  if (!value || typeof value !== "object") return;
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string" && (key.endsWith("SessionFile") || key === "sessionFile" || key === "resultPath" || key === "path") && !isAbsolute(entry)) fail("invalid_request", `${key} must be absolute`);
    if (key === "uri") { try { const url = new URL(entry as string); if (url.username || url.password) throw Error(); } catch { fail("invalid_request", "URI must be explicit and contain no credentials"); } }
    if (entry && typeof entry === "object") inspectPaths(entry);
  }
}
export function validate<T>(schema: any, value: unknown, stored = false): T {
  if (!Value.Check(schema, value)) fail(stored ? "store_invalid_schema" : "invalid_request", stored ? "Invalid stored record" : "Invalid fields for orchestration action");
  try { inspectPaths(value); } catch (e) { if (stored) fail("store_invalid_schema", "Invalid stored locator"); throw e; }
  return value as T;
}
export function request(value: unknown): Request {
  try {
    const json = JSON.stringify(value, (_key, item) => {
      if (["undefined", "function", "symbol", "bigint"].includes(typeof item) || (typeof item === "number" && !Number.isFinite(item))) fail("invalid_request", "Expected JSON values, not omitted or non-finite attributes");
      return item;
    });
    if (json === undefined) fail("invalid_request", "Expected JSON input");
    if (Buffer.byteLength(json, "utf8") > 65536) fail("payload_too_large", "Request exceeds 64 KiB");
  } catch (e) { if (e instanceof OrchestrationError) throw e; fail("invalid_request", "Expected JSON input"); }
  const r = validate<Request>(parameters, value);
  if (r.action === "get" && (r.offset ?? 0) > 0 && r.expectedRevision === undefined) fail("invalid_request", "Positive offsets require expectedRevision");
  if (r.action === "update_binding" && r.expectedSessionFile && r.status) fail("invalid_request", "Relocation and closure require separate calls");
  if (r.action === "upsert_assignment") {
    if (Object.hasOwn(r, "nativeTaskSessionId") !== Object.hasOwn(r, "nativeTaskId") || ((r.nativeTaskSessionId === null) !== (r.nativeTaskId === null))) fail("invalid_request", "Set or clear both native task fields together");
    if (r.assignmentId && (Object.hasOwn(r, "workerId") || Object.hasOwn(r, "contextProjectId"))) fail("immutable_field", "Assignment worker and project are immutable");
  }
  return r;
}
export function entity<T>(schema: any, value: T, stored = false): T {
  validate(schema, value, stored);
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (key.endsWith("At") && item !== null) {
      const date = new Date(item as string);
      if (!Number.isFinite(date.getTime()) || date.toISOString() !== item) fail(stored ? "store_invalid_schema" : "invalid_request", "Expected a UTC ISO timestamp");
    }
  }
  if (bytes(value) > 16384) fail(stored ? "store_invalid_schema" : "payload_too_large", "Entity exceeds 16 KiB");
  return value;
}
// Fixed field order makes comparisons independent of the caller's JSON property order.
export function canonicalBinding(binding: Binding | null): Binding | null {
  if (binding === null) return null;
  validate(bindingSchema, binding);
  const fields = {
    pi_session: ["piSessionId", "sessionFile", "terminalId"], native_subagent: ["parentSessionId", "childId", "parentSessionFile", "childSessionId", "childSessionFile"], external: ["system", "externalId", "terminalId"],
  }[binding.kind];
  return Object.fromEntries([ ["kind", binding.kind], ...fields.filter(key => Object.hasOwn(binding, key)).map(key => [key, (binding as any)[key]]) ]) as Binding;
}
export function canonicalSource(source: Source): { source: Source; json: string; key: string } {
  validate(sourceSchema, source);
  const fields = {
    native_subagent_run: ["parentSessionId", "childId", "runId", "resultPath"], pi_journal_entry: ["sessionId", "sessionFile", "entryId"], transport_file: ["path", "sha256"], context_document: ["projectId", "artifactId", "version"], external_ref: ["uri", "revision"],
  }[source.kind];
  const normalized = Object.fromEntries([ ["kind", source.kind], ...fields.filter(key => Object.hasOwn(source, key)).map(key => [key, (source as any)[key]]) ]) as Source;
  if (normalized.kind === "transport_file") normalized.sha256 = normalized.sha256.toLowerCase();
  if (normalized.kind === "context_document") { normalized.projectId = normalized.projectId.toLowerCase(); normalized.artifactId = normalized.artifactId.toLowerCase(); }
  const identity = source.kind === "native_subagent_run" ? fields.slice(0, 3) : fields;
  return { source: normalized, json: JSON.stringify(normalized), key: JSON.stringify(identity.map(key => (normalized as any)[key])) };
}
const summarySchema = object({ id: uuid, title: label, status: enums("active", "closed"), contextProjectId: nullable(uuid), managerSessionId: nativeId, managerGeneration: positive, revision: positive });
export const resultSchema = Type.Union([
  summarySchema,
  object({ ...relationshipSchema.properties, counts: object({ workers: integer, assignments: integer, report_refs: integer, manager_history: integer }) }),
  Type.Array(summarySchema), Type.Array(workerSchema), Type.Array(assignmentSchema), Type.Array(reportSchema), Type.Array(historySchema),
  object({ id: uuid }), object({ workerId: uuid, bindingVersion: integer }), object({ assignmentId: uuid }), object({ reportRefId: uuid }),
]);
export type Result = Static<typeof resultSchema>;
export type MutationResult = { id: string } | { workerId: string; bindingVersion: number } | { assignmentId: string } | { reportRefId: string };
export type Envelope = { relationshipId?: string; revision?: number; relationship?: Static<typeof summarySchema>; result: Result; duplicate?: boolean; nextOffset?: number; nextAfterId?: string };
export const errorCodes = ["invalid_request", "unsupported_host", "session_not_durable", "confirmation_unavailable", "cancelled", "stale_session", "store_busy", "store_unavailable", "store_invalid_schema", "not_found", "relationship_closed", "not_owner", "revision_conflict", "owner_mismatch", "locator_mismatch", "immutable_field", "name_conflict", "reference_conflict", "cursor_reset", "payload_too_large"] as const;
export type ErrorCode = typeof errorCodes[number];
export const outputSchema = Type.Union([
  object({ relationshipId: optional(uuid), revision: optional(positive), relationship: optional(summarySchema), result: resultSchema, duplicate: optional(Type.Boolean()), nextOffset: optional(integer), nextAfterId: optional(uuid) }),
  object({ error: object({ code: enums(...errorCodes), message: Type.String(), hints: optional(Type.Record(Type.String(), Type.Unknown())) }) }),
]);
export const sameActor = (a: Actor | null, b: Actor | null) => a === null ? b === null : b !== null && a.sessionId === b.sessionId && a.sessionFile === b.sessionFile;
export const summary = (r: Relationship) => ({ id: r.id, title: r.title, status: r.status, contextProjectId: r.contextProjectId, managerSessionId: r.managerSessionId, managerGeneration: r.managerGeneration, revision: r.revision });
