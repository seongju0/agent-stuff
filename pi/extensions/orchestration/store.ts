import { DatabaseSync } from "node:sqlite";
import { closeSync, statSync, mkdirSync, openSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { OrchestrationError, fail, request, entity, canonicalSource, canonicalBinding, summary, bytes, validate, actorSchema, relationshipSchema, workerSchema, assignmentSchema, reportSchema, historySchema, type Actor, type Request, type Relationship, type Worker, type Assignment, type Report, type History, type Envelope, type MutationResult } from "./contracts.ts";

const APP = 0x4f524348;
const positive = (name: string) => `${name} INTEGER NOT NULL CHECK(${name}>0)`;
const nonnegative = (name: string) => `${name} INTEGER NOT NULL CHECK(${name}>=0)`;
const state = (name: string, values: string[]) => `${name} TEXT NOT NULL CHECK(${name} IN (${values.map(v => `'${v}'`).join(",")}))`;
const schema = {
  relationships: `CREATE TABLE relationships (id TEXT PRIMARY KEY NOT NULL, title TEXT NOT NULL, ${state("status", ["active", "closed"])}, context_project_id TEXT, manager_session_id TEXT NOT NULL, manager_session_file TEXT NOT NULL, manager_terminal_id TEXT, ${positive("manager_generation")}, ${positive("revision")}, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  manager_history: `CREATE TABLE manager_history (id TEXT PRIMARY KEY NOT NULL, relationship_id TEXT NOT NULL REFERENCES relationships(id), ${positive("generation")}, ${state("event", ["created", "transferred", "rebound"])}, session_id TEXT NOT NULL, session_file TEXT NOT NULL, terminal_id TEXT, previous_session_id TEXT, previous_session_file TEXT, reason TEXT, recorded_at TEXT NOT NULL, CHECK(event != 'transferred' OR reason IS NOT NULL))`,
  workers: `CREATE TABLE workers (id TEXT PRIMARY KEY NOT NULL, relationship_id TEXT NOT NULL REFERENCES relationships(id), name TEXT NOT NULL, ${state("status", ["active", "retired"])}, binding_json TEXT CHECK(binding_json IS NULL OR json_valid(binding_json)), ${nonnegative("binding_version")}, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(relationship_id,name), UNIQUE(relationship_id,id))`,
  assignments: `CREATE TABLE assignments (id TEXT PRIMARY KEY NOT NULL, relationship_id TEXT NOT NULL REFERENCES relationships(id), worker_id TEXT NOT NULL, title TEXT NOT NULL, ${state("status", ["open", "closed"])}, context_project_id TEXT, issued_by_session_id TEXT NOT NULL, ${positive("issued_by_generation")}, ${nonnegative("worker_binding_version")}, worker_binding_snapshot_json TEXT CHECK(worker_binding_snapshot_json IS NULL OR json_valid(worker_binding_snapshot_json)), initial_return_terminal_id TEXT, current_return_terminal_id TEXT, native_task_session_id TEXT, native_task_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, CHECK((native_task_session_id IS NULL) = (native_task_id IS NULL)), FOREIGN KEY(relationship_id,worker_id) REFERENCES workers(relationship_id,id), UNIQUE(relationship_id,id))`,
  report_refs: `CREATE TABLE report_refs (id TEXT PRIMARY KEY NOT NULL, relationship_id TEXT NOT NULL REFERENCES relationships(id), assignment_id TEXT NOT NULL, ${state("source_kind", ["native_subagent_run", "pi_journal_entry", "transport_file", "context_document", "external_ref"])}, source_json TEXT NOT NULL CHECK(json_valid(source_json)), source_key TEXT NOT NULL, recorded_by_session_id TEXT NOT NULL, recorded_at TEXT NOT NULL, body_read_asserted_at TEXT, ${state("disposition", ["pending", "accepted", "rejected", "superseded"])}, disposition_by_session_id TEXT, disposition_at TEXT, disposition_note TEXT, FOREIGN KEY(relationship_id,assignment_id) REFERENCES assignments(relationship_id,id), UNIQUE(assignment_id,source_kind,source_key))`,
  relationships_manager: "CREATE INDEX relationships_manager ON relationships(manager_session_id,status)",
  history_order: "CREATE INDEX history_order ON manager_history(relationship_id,recorded_at,id)",
};
const schemas = { relationships: relationshipSchema, workers: workerSchema, assignments: assignmentSchema, report_refs: reportSchema, manager_history: historySchema };
type Table = keyof typeof schemas;
const special: Record<string, string> = { binding: "binding_json", workerBindingSnapshot: "worker_binding_snapshot_json", source: "source_json" };
const column = (key: string) => special[key] ?? key.replace(/[A-Z]/g, char => `_${char.toLowerCase()}`);
const publicKey = (key: string) => Object.keys(special).find(k => special[k] === key) ?? key.replace(/_([a-z])/g, (_, char) => char.toUpperCase());
function decode<T>(table: Table, row: any): T {
  if (!row) fail("not_found", "Record not found");
  let value: any;
  try { value = Object.fromEntries(Object.entries(row).map(([key, item]) => [publicKey(key), key.endsWith("_json") && item !== null ? JSON.parse(item as string) : item])); }
  catch { fail("store_invalid_schema", "Invalid stored JSON"); }
  entity(schemas[table], value, true);
  if (table === "report_refs") {
    const canonical = canonicalSource(value.source);
    if (canonical.key !== value.sourceKey || value.sourceKind !== value.source.kind || canonical.json !== row.source_json || (value.disposition === "accepted" && !value.bodyReadAssertedAt)) fail("store_invalid_schema", "Invalid report provenance");
  }
  if (table === "assignments" && ((value.nativeTaskSessionId === null) !== (value.nativeTaskId === null))) fail("store_invalid_schema", "Invalid task pair");
  if (table === "manager_history" && ((value.event === "transferred") !== (value.reason !== null))) fail("store_invalid_schema", "Invalid manager history reason");
  return value;
}
function write(db: DatabaseSync, table: Table, value: any, update = false) {
  entity(schemas[table], value);
  const keys = Object.keys(value);
  const values = keys.map(key => special[key] ? value[key] === null ? null : JSON.stringify(value[key]) : value[key]);
  if (update) db.prepare(`UPDATE ${table} SET ${keys.map(key => `${column(key)}=?`).join(",")} WHERE id=?`).run(...values, value.id);
  else db.prepare(`INSERT INTO ${table} (${keys.map(column).join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...values);
}
function get<T>(db: DatabaseSync, table: Table, id: string, relationshipId?: string): T {
  const row = db.prepare(`SELECT * FROM ${table} WHERE id=?${relationshipId ? " AND relationship_id=?" : ""}`).get(...(relationshipId ? [id, relationshipId] : [id]));
  return decode<T>(table, row);
}
const normalize = (sql: string) => sql.replace(/\s+/g, " ").trim();
function validateSchema(db: DatabaseSync) {
  if (db.prepare("PRAGMA application_id").get()!.application_id !== APP || db.prepare("PRAGMA user_version").get()!.user_version !== 1) fail("store_invalid_schema", "Unsupported orchestration store markers");
  const rows = db.prepare("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'").all();
  if (rows.length !== Object.keys(schema).length || rows.some(row => !Object.hasOwn(schema, row.name as string) || normalize(row.sql as string) !== normalize(schema[row.name as keyof typeof schema]))) fail("store_invalid_schema", "Unsupported orchestration schema");
}
function translated(error: unknown): never {
  if (error instanceof OrchestrationError) throw error;
  const e = error as any;
  if (e.errcode === 5 || e.errcode === 6 || /database is (locked|busy)/i.test(e.message ?? "")) fail("store_busy", "Store is busy; read current state before a fresh explicit attempt");
  if (/UNIQUE constraint failed: workers.relationship_id, workers.name/.test(e.message ?? "")) fail("name_conflict", "Worker name is reserved in this relationship");
  if (/constraint failed/i.test(e.message ?? "")) fail("invalid_request", "Relationship membership or stored value constraint failed");
  if (e.errcode === 11 || e.errcode === 26) fail("store_invalid_schema", "Store is not a valid orchestration database");
  fail("store_unavailable", "Orchestration store could not be accessed");
}

/** Each call owns a short connection/transaction. No callbacks or awaits under a lock. */
export class OrchestrationStore {
  private readonly agentDir: string;
  private storePath: string;
  constructor(agentDir: string) {
    this.agentDir = resolve(agentDir);
    this.storePath = join(this.agentDir, "orchestration", "relationships.sqlite");
  }
  get path(): string { return this.storePath; }
  private withDb<T>(create: boolean, mutation: boolean, missing: () => T, operation: (db: DatabaseSync) => T): T {
    let db: DatabaseSync | undefined;
    let transaction = false;
    try {
      let canonicalDir: string;
      try { canonicalDir = realpathSync(this.agentDir); }
      catch (error: any) {
        if (error.code !== "ENOENT") throw error;
        if (!create) return missing();
        mkdirSync(this.agentDir, { recursive: true, mode: 0o700 });
        canonicalDir = realpathSync(this.agentDir);
      }
      this.storePath = join(canonicalDir, "orchestration", "relationships.sqlite");
      let exists = true;
      try { if (!statSync(this.path).isFile()) fail("store_unavailable", "Store is not a regular file"); }
      catch (error: any) { if (error.code === "ENOENT") exists = false; else throw error; }
      if (!exists) {
        if (!create) return missing();
        mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
        try { closeSync(openSync(this.path, "wx", 0o600)); } catch (e: any) { if (e.code !== "EEXIST") throw e; }
      }
      db = new DatabaseSync(this.path, { readOnly: !mutation });
      db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=0;");
      if (mutation) db.exec("PRAGMA synchronous=FULL;");
      // New SQLite files default to DELETE. Refuse incompatible existing policy rather
      // than rewriting an unvalidated file's journal header (including on passive reads).
      if (db.prepare("PRAGMA journal_mode").get()!.journal_mode !== "delete") fail("store_invalid_schema", "Expected DELETE rollback journal");
      db.exec(mutation ? "BEGIN IMMEDIATE" : "BEGIN"); transaction = true;
      const empty = db.prepare("SELECT count(*) AS n FROM sqlite_master").get()!.n === 0;
      if (create && empty && db.prepare("PRAGMA application_id").get()!.application_id === 0 && db.prepare("PRAGMA user_version").get()!.user_version === 0) {
        for (const sql of Object.values(schema)) db.exec(sql);
        db.exec(`PRAGMA application_id=${APP}; PRAGMA user_version=1;`);
      }
      validateSchema(db);
      if (db.prepare("PRAGMA foreign_key_check").get()) fail("store_invalid_schema", "Invalid stored relationship membership");
      const result = operation(db);
      db.exec("COMMIT"); transaction = false;
      return result;
    } catch (error) { if (transaction) { try { db?.exec("ROLLBACK"); } catch {} } return translated(error); }
    finally { db?.close(); }
  }
  orientation(actor: Actor | null): { relationships: ReturnType<typeof summary>[]; count: number } {
    return this.withDb(false, false, () => ({ relationships: [], count: 0 }), db => {
      if (!actor) return { relationships: [], count: 0 };
      const args = [actor.sessionId, actor.sessionFile];
      const count = Number(db.prepare("SELECT count(*) AS n FROM relationships WHERE manager_session_id=? AND manager_session_file=? AND status='active'").get(...args)!.n);
      const rows = db.prepare("SELECT * FROM relationships WHERE manager_session_id=? AND manager_session_file=? AND status='active' ORDER BY id LIMIT 50").all(...args);
      return { count, relationships: rows.map(row => summary(decode<Relationship>("relationships", row))) };
    });
  }
  read(input: Request, actor: Actor | null): Envelope {
    const r = request(input);
    if (r.action !== "list" && r.action !== "get") fail("invalid_request", "Expected read action");
    return this.withDb(false, false, () => r.action === "list" ? { result: [] } : fail("not_found", "Relationship not found"), db => {
      if (r.action === "list") {
        const clauses: string[] = []; const args: any[] = [];
        if (r.status) { clauses.push("status=?"); args.push(r.status); }
        if (r.mineOnly) {
          if (!actor) return { result: [] };
          clauses.push("manager_session_id=? AND manager_session_file=?"); args.push(actor.sessionId, actor.sessionFile);
        }
        if (r.afterId) { clauses.push("id>?"); args.push(r.afterId); }
        const rows = db.prepare(`SELECT * FROM relationships ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""} ORDER BY id LIMIT ?`).all(...args, (r.limit ?? 25) + 1);
        const result: any[] = [];
        for (const row of rows) {
          const next = summary(decode<Relationship>("relationships", row));
          if (result.length === (r.limit ?? 25) || bytes({ result: [...result, next], nextAfterId: next.id }) > 32768) return { result, nextAfterId: result.at(-1).id };
          result.push(next);
        }
        return { result };
      }
      const relationship = get<Relationship>(db, "relationships", r.relationshipId);
      if (r.expectedRevision !== undefined && relationship.revision !== r.expectedRevision) fail("cursor_reset", "Relationship changed; restart pagination", { revision: relationship.revision });
      const envelope = { relationshipId: relationship.id, revision: relationship.revision, relationship: summary(relationship) };
      if (!r.section || r.section === "summary") {
        const counts = Object.fromEntries(["workers", "assignments", "report_refs", "manager_history"].map(table => [table, Number(db.prepare(`SELECT count(*) AS n FROM ${table} WHERE relationship_id=?`).get(relationship.id)!.n)])) as { workers: number; assignments: number; report_refs: number; manager_history: number };
        return { ...envelope, result: { ...relationship, counts } };
      }
      const table: Table = ({ workers: "workers", assignments: "assignments", reports: "report_refs", history: "manager_history" } as const)[r.section];
      const rows = db.prepare(`SELECT * FROM ${table} WHERE relationship_id=? ORDER BY ${table === "manager_history" ? "recorded_at,id" : "id"} LIMIT ? OFFSET ?`).all(relationship.id, (r.limit ?? 25) + 1, r.offset ?? 0);
      const result: any[] = [];
      for (const row of rows) {
        const next = decode(table, row);
        if (result.length === (r.limit ?? 25) || bytes({ ...envelope, result: [...result, next], nextOffset: (r.offset ?? 0) + result.length + 1 }) > 32768) {
          if (!result.length) fail("payload_too_large", "One row exceeds page budget");
          return { ...envelope, result, nextOffset: (r.offset ?? 0) + result.length };
        }
        result.push(next);
      }
      return { ...envelope, result };
    });
  }
  mutate(input: Request, actor: Actor, confirmedRoleChange = false): Envelope {
    const r = request(input);
    if (r.action === "list" || r.action === "get") fail("invalid_request", "Expected mutation");
    // The registration owner derives this binding from the durable current native session.
    if (!actor) fail("session_not_durable", "A durable native session is required");
    validate(actorSchema, actor);
    if (r.action === "create" && !confirmedRoleChange) fail("confirmation_unavailable", "Native human confirmation required");
    return this.withDb(r.action === "create", true, () => fail("not_found", "Relationship not found"), db => {
      const now = new Date().toISOString();
      if (r.action === "create") {
        const relationship: Relationship = { id: randomUUID(), title: r.title, status: "active", contextProjectId: r.contextProjectId ?? null, managerSessionId: actor.sessionId, managerSessionFile: actor.sessionFile, managerTerminalId: r.managerTerminalId ?? null, managerGeneration: 1, revision: 1, createdAt: now, updatedAt: now };
        write(db, "relationships", relationship);
        this.history(db, relationship, "created", null, null, now);
        return { relationshipId: relationship.id, revision: 1, result: summary(relationship) };
      }
      const relationship = get<Relationship>(db, "relationships", r.relationshipId);
      const hints = { revision: relationship.revision, managerSessionId: relationship.managerSessionId, managerSessionFile: relationship.managerSessionFile };
      if (relationship.status !== "active") fail("relationship_closed", "Relationship is permanently closed", hints);
      const sameId = actor.sessionId === relationship.managerSessionId;
      const sameFile = actor.sessionFile === relationship.managerSessionFile;
      const relocation = r.action === "update_binding" && !sameFile && sameId && r.expectedSessionFile === relationship.managerSessionFile;
      if (r.action === "transfer") {
        if (r.expectedFromManagerSessionId !== relationship.managerSessionId || r.expectedFromSessionFile !== relationship.managerSessionFile) fail("owner_mismatch", "Expected former manager does not match", hints);
        if (sameId) fail("invalid_request", "Same-ID relocation requires update_binding");
        if (!confirmedRoleChange) fail("confirmation_unavailable", "Native human confirmation required");
      } else {
        if (!sameId) fail("not_owner", "Current session is not the manager", hints);
        if (r.action === "update_binding" && r.expectedSessionFile && sameFile) fail("invalid_request", "expectedSessionFile is only for relocation");
        if (!sameFile && !relocation) fail("locator_mismatch", "Current session locator differs; explicit relocation required", hints);
        if (relocation && !confirmedRoleChange) fail("confirmation_unavailable", "Native human relocation confirmation required");
      }
      if (r.action === "record_report") {
        get<Assignment>(db, "assignments", r.assignmentId, relationship.id);
        const source = canonicalSource(r.source);
        const duplicate = db.prepare("SELECT * FROM report_refs WHERE assignment_id=? AND source_kind=? AND source_key=?").get(r.assignmentId, r.source.kind, source.key);
        if (duplicate) {
          const stored = decode<Report>("report_refs", duplicate);
          if (JSON.stringify(stored.source) !== source.json) fail("reference_conflict", "Source identity already has a different payload");
          return { relationshipId: relationship.id, revision: relationship.revision, result: { reportRefId: stored.id }, duplicate: true };
        }
      }
      if (r.expectedRevision !== relationship.revision) fail("revision_conflict", "Relationship changed; read current state", hints);
      if (relationship.revision === Number.MAX_SAFE_INTEGER) fail("invalid_request", "Revision exhausted");
      let result: MutationResult;
      if (r.action === "transfer" || r.action === "update_binding") {
        const previous = { ...relationship };
        if (r.action === "transfer") {
          relationship.managerSessionId = actor.sessionId; relationship.managerSessionFile = actor.sessionFile;
          relationship.managerTerminalId = r.managerTerminalId ?? null; relationship.managerGeneration++;
          this.history(db, relationship, "transferred", previous, r.reason, now);
        } else {
          if (!relocation && (!Object.hasOwn(r, "managerTerminalId") || r.managerTerminalId === relationship.managerTerminalId) && !r.status) fail("invalid_request", "At least one effective change required");
          if (Object.hasOwn(r, "managerTerminalId")) relationship.managerTerminalId = r.managerTerminalId!;
          if (r.status) relationship.status = r.status;
          if (relocation) { relationship.managerSessionFile = actor.sessionFile; this.history(db, relationship, "rebound", previous, null, now); }
        }
        result = { id: relationship.id };
      } else if (r.action === "upsert_worker") {
        const worker: Worker = r.workerId ? get(db, "workers", r.workerId, relationship.id) : { id: randomUUID(), relationshipId: relationship.id, name: r.name!, status: "active", binding: null, bindingVersion: 0, createdAt: now, updatedAt: now };
        if (r.name !== undefined) worker.name = r.name;
        if (r.status !== undefined) worker.status = r.status;
        if (Object.hasOwn(r, "binding")) {
          const binding = canonicalBinding(r.binding!);
          if (JSON.stringify(canonicalBinding(worker.binding)) !== JSON.stringify(binding)) worker.bindingVersion++;
          worker.binding = binding;
        }
        worker.updatedAt = now; write(db, "workers", worker, !!r.workerId); result = { workerId: worker.id, bindingVersion: worker.bindingVersion };
      } else if (r.action === "upsert_assignment") {
        let assignment: Assignment;
        if (r.assignmentId) assignment = get(db, "assignments", r.assignmentId, relationship.id);
        else {
          if (!r.workerId || !r.title) fail("invalid_request", "New assignment requires workerId and title");
          const worker = get<Worker>(db, "workers", r.workerId, relationship.id);
          if (worker.status !== "active") fail("invalid_request", "Reactivate retired worker before assigning new work");
          assignment = { id: randomUUID(), relationshipId: relationship.id, workerId: worker.id, title: r.title, status: "open", contextProjectId: r.contextProjectId ?? null, issuedBySessionId: actor.sessionId, issuedByGeneration: relationship.managerGeneration, workerBindingVersion: worker.bindingVersion, workerBindingSnapshot: worker.binding, initialReturnTerminalId: r.returnTerminalId ?? null, currentReturnTerminalId: r.returnTerminalId ?? null, nativeTaskSessionId: null, nativeTaskId: null, createdAt: now, updatedAt: now };
        }
        if (r.title !== undefined) assignment.title = r.title;
        if (r.status !== undefined) assignment.status = r.status;
        if (Object.hasOwn(r, "returnTerminalId")) assignment.currentReturnTerminalId = r.returnTerminalId!;
        if (Object.hasOwn(r, "nativeTaskId")) { assignment.nativeTaskId = r.nativeTaskId!; assignment.nativeTaskSessionId = r.nativeTaskSessionId!; }
        assignment.updatedAt = now; write(db, "assignments", assignment, !!r.assignmentId); result = { assignmentId: assignment.id };
      } else if (r.action === "record_report") {
        const source = canonicalSource(r.source);
        const report: Report = { id: randomUUID(), relationshipId: relationship.id, assignmentId: r.assignmentId, source: source.source, sourceKind: r.source.kind, sourceKey: source.key, recordedBySessionId: actor.sessionId, recordedAt: now, bodyReadAssertedAt: null, disposition: "pending", dispositionBySessionId: null, dispositionAt: null, dispositionNote: null };
        write(db, "report_refs", report); result = { reportRefId: report.id };
      } else {
        const report = get<Report>(db, "report_refs", r.reportRefId, relationship.id);
        const beforeReview = JSON.stringify(report);
        if (!r.markBodyRead && r.disposition === undefined && !Object.hasOwn(r, "note")) fail("invalid_request", "At least one review change required");
        if (r.markBodyRead && !report.bodyReadAssertedAt) report.bodyReadAssertedAt = now;
        if (r.disposition === "accepted" && !report.bodyReadAssertedAt) fail("invalid_request", "Acceptance requires a body-read assertion");
        if (r.disposition !== undefined) report.disposition = r.disposition;
        if (Object.hasOwn(r, "note")) report.dispositionNote = r.note!;
        if (r.disposition !== undefined || Object.hasOwn(r, "note")) { report.dispositionBySessionId = actor.sessionId; report.dispositionAt = now; }
        if (JSON.stringify(report) === beforeReview) fail("invalid_request", "At least one effective review change required");
        write(db, "report_refs", report, true); result = { reportRefId: report.id };
      }
      relationship.revision++; relationship.updatedAt = now; write(db, "relationships", relationship, true);
      return { relationshipId: relationship.id, revision: relationship.revision, result };
    });
  }
  private history(db: DatabaseSync, r: Relationship, event: History["event"], previous: Relationship | null, reason: string | null, now: string) {
    write(db, "manager_history", { id: randomUUID(), relationshipId: r.id, generation: r.managerGeneration, event, sessionId: r.managerSessionId, sessionFile: r.managerSessionFile, terminalId: r.managerTerminalId, previousSessionId: previous?.managerSessionId ?? null, previousSessionFile: previous?.managerSessionFile ?? null, reason, recordedAt: now });
  }
}
