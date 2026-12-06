import { randomUUID } from "node:crypto";
import type { Task } from "./state.ts";

export type TaskNativeRequest = { v: 1; id: string; sessionId: string; generation: string; domain: "task"; action: string; input: Record<string, unknown> };
export class NativeError extends Error {
  constructor(public code: string, message: string) { super(message); }
}
export const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");
export const uuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function request(value: unknown): TaskNativeRequest {
  const r = value as TaskNativeRequest;
  if (!r || typeof r !== "object" || Object.keys(r).sort().join(",") !== "action,domain,generation,id,input,sessionId,v"
    || r.v !== 1 || r.domain !== "task" || !uuid(r.id) || !uuid(r.generation) || typeof r.sessionId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(r.sessionId)
    || typeof r.action !== "string" || !r.input || typeof r.input !== "object" || Array.isArray(r.input)) throw new NativeError("invalid_request", "Invalid Task native request");
  if (bytes(r) > 128 * 1024) throw new NativeError("payload_too_large", "Task request exceeds 128 KiB");
  return r;
}
export function fields(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new NativeError("invalid_request", "Unexpected input field");
}
export function limit(input: Record<string, unknown>) {
  const n = input.limit ?? 50;
  if (!Number.isInteger(n) || (n as number) < 1 || (n as number) > 50) throw new NativeError("invalid_request", "limit must be 1–50");
  return n as number;
}
export const summary = (task: Task & { blockedBy: string[] }) => ({ id: task.id, subject: task.subject, status: task.status, createdAt: task.createdAt, updatedAt: task.updatedAt, dependencyCount: task.dependsOn.length, blockedCount: task.blockedBy.length });

// References are owner issued, revision-bound and bounded independently of Task storage.
export class TaskCursors {
  private cursors = new Map<string, { identity: string; position: number }>();
  position(cursor: unknown, identity: string) {
    if (cursor === undefined) return 0;
    if (typeof cursor !== "string" || this.cursors.get(cursor)?.identity !== identity) throw new NativeError("cursor_reset", "Tasks changed; reload this page");
    return this.cursors.get(cursor)!.position;
  }
  issue(identity: string, position: number) {
    const token = randomUUID();
    this.cursors.set(token, { identity, position });
    if (this.cursors.size > 256) this.cursors.delete(this.cursors.keys().next().value!);
    return token;
  }
  clear() { this.cursors.clear(); }
  page<T>(all: T[], input: Record<string, unknown>, identity: string, envelope: Record<string, unknown>): Record<string, unknown> & { items: T[]; nextCursor: string | null } {
    const start = this.position(input.cursor, identity);
    const items: T[] = [];
    const count = limit(input);
    let end = start;
    while (end < all.length && items.length < count) {
      if (bytes({ ...envelope, items: [...items, all[end]], nextCursor: "x".repeat(36) }) > 256 * 1024) break;
      items.push(all[end++]);
    }
    if (end === start && end < all.length) throw new NativeError("payload_too_large", "Task row exceeds native page budget");
    return { ...envelope, items, nextCursor: end < all.length ? this.issue(identity, end) : null };
  }
}
