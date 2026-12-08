import { spawn } from "node:child_process";

/** Subscribe before reading. The observer's first paint includes current output,
 * then every output change wakes a fresh screen read. In-flight reads coalesce
 * wakes, so output arriving between a read and its result cannot be lost.
 * Stream bytes are only wakeups: readiness is always checked on a real snapshot.
 * Used with attach --observe (output) and events (layout/label changes).
 */
export function observeUntil({ args, snapshot, accept, seconds, signal }) {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn("hc", args, { stdio: ["ignore", "pipe", "ignore"] });
    let settled = false, reading = false, dirty = false, expired = false;
    let timer;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      // This ends only the local read-only observer, never its target terminal.
      child.kill();
      if (error) reject(error); else resolve(result);
    };
    const abort = () => finish(new Error("Console wait aborted; do not replay."));
    const check = async () => {
      dirty = true;
      if (reading || settled) return;
      reading = true;
      dirty = false;
      try {
        const value = await snapshot();
        if (settled) return;
        if (accept(value)) finish(undefined, { value, done: true });
        else if (expired) finish(undefined, { value, done: false });
      } catch (error) { finish(error); }
      finally {
        reading = false;
        if (dirty && !settled) void check();
      }
    };
    child.stdout.on("data", () => { void check(); });
    child.on("error", () => finish(new Error("Herdr observer could not start; nothing was replayed.")));
    child.on("close", () => {
      if (!settled) finish(new Error("Herdr observer ended before readiness was confirmed; inspect console_read / console_status."));
    });
    signal?.addEventListener("abort", abort, { once: true });
    // A timeout is a deadline, not a polling interval. One final snapshot covers
    // output at the deadline (and timeoutSeconds=0), without repeating input.
    timer = setTimeout(() => { expired = true; void check(); }, seconds * 1000);
    if (signal?.aborted) abort();
  });
}
