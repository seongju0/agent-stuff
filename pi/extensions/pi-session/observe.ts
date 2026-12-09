import { spawn } from "node:child_process";

/** One read-only Core subscription per attempt. Versions coalesce notifications
 * during snapshots; callers always subscribe before reading and wait only for a
 * newer version, never a timer-driven polling interval. */
export function observe(hc: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const child = spawn(hc, ["events", "--json", "--label", "herdr-chat.role=host", "--doc", "herdr-app"], { stdio: ["ignore", "pipe", "ignore"] });
  let version = 0, ended = false;
  const closed = new Promise<void>(resolve => child.once("close", () => resolve()));
  const listeners = new Set<() => void>();
  const wake = () => { version++; for (const f of [...listeners]) f(); };
  child.stdout.on("data", wake);
  child.on("error", () => { ended = true; wake(); });
  child.on("close", () => { ended = true; wake(); });
  const wait = (after: number, abortSignal = signal) => new Promise<void>((resolve, reject) => {
    const check = () => {
      if (abortSignal.aborted || ended || version > after) {
        listeners.delete(check);
        abortSignal.removeEventListener("abort", check);
        if (abortSignal.aborted || ended) reject(new Error("observer unavailable")); else resolve();
      }
    };
    listeners.add(check);
    abortSignal.addEventListener("abort", check, { once: true });
    check();
  });
  return {
    get version() { return version; },
    // First stream output establishes subscription before any snapshot.
    ready: () => wait(0),
    wait,
    async close() {
      ended = true; child.kill(); wake();
      // Only this local read-only helper, never the independent host/backend.
      const force = setTimeout(() => child.kill("SIGKILL"), 1000);
      try { await closed; } finally { clearTimeout(force); }
    },
  };
}
