import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

const MAX_FRAME = 16 * 1024 * 1024;
export type Update = { sessionUpdate: string; [key: string]: any };
export type Permission = { sessionId: string; toolCall: any; options: { optionId: string; name: string; kind: string }[] };
export class RpcError extends Error {
  constructor(public code: number, message: string) { super(`ACP ${code}: ${message}`); }
}

/** One active bootstrap budget, paused only by finite human permission waits. */
export class BootstrapBudget {
  private remaining = 120_000;
  private started = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private waits = 0;
  readonly controller = new AbortController();
  constructor() { this.resume(); }
  private resume() {
    if (this.timer || this.controller.signal.aborted) return;
    this.started = Date.now();
    this.timer = setTimeout(() => this.controller.abort(new Error("Context bootstrap active budget exhausted")), Math.max(0, this.remaining));
  }
  pause() {
    if (this.waits++ === 0 && this.timer) { clearTimeout(this.timer); this.timer = undefined; this.remaining -= Date.now() - this.started; }
    let released = false;
    return () => { if (released) return; released = true; if (--this.waits === 0) this.resume(); };
  }
  close() { clearTimeout(this.timer); this.timer = undefined; }
}

/** Narrow ACP v1 stdio owner. No Pi RPC, client filesystem or terminal services. */
export class AcpPeer {
  private child: ChildProcessWithoutNullStreams;
  private pending = new Map<number, { resolve(value: any): void; reject(error: Error): void }>();
  private sequence = 0;
  private reverseRequests = new Set<string | number>();
  private failure?: Error;
  private closing?: Promise<void>;
  private exited: Promise<void>;
  private ended = false;
  private stderr = Buffer.alloc(0);
  sessionId?: string;
  inTurn = false;
  private turn?: Promise<any>;
  constructor(cwd: string, private onUpdate: (update: Update) => void,
    private onPermission: (request: Permission) => Promise<any>, private onFailure: (error: Error) => void) {
    const env = { ...process.env };
    // Native AGY hooks must establish their own conversation identity. Do not
    // pass a parent Context/Pi session binding as an accidental fallback.
    delete env.CONTEXT_SESSION_ID; delete env.PI_SESSION_ID; delete env.PI_SESSION_FILE;
    this.child = spawn("agy", ["acp", "--dangerously-skip-permissions"], { cwd, env, shell: false, detached: process.platform !== "win32", stdio: ["pipe", "pipe", "pipe"] });
    this.exited = new Promise(resolve => this.child.once("close", () => { this.ended = true; resolve(); }));
    this.child.once("error", error => this.fail(error));
    this.child.once("exit", (code, signal) => this.fail(new Error(`AGY exited (code=${code}, signal=${signal}). ${this.stderr.toString("utf8")}`)));
    this.child.stdin.on("error", error => this.fail(error));
    this.child.stdout.on("error", error => this.fail(error));
    this.child.stderr.on("error", error => this.fail(error));
    this.child.stderr.on("data", (chunk: Buffer) => { this.stderr = Buffer.concat([this.stderr, chunk]).subarray(-8192); });
    // Buffer bytes until complete lines, preserving split UTF-8 sequences.
    let buffer = Buffer.alloc(0);
    this.child.stdout.on("data", (chunk: Buffer) => {
      if (this.failure) return;
      buffer = Buffer.concat([buffer, chunk]);
      let newline: number;
      while ((newline = buffer.indexOf(10)) !== -1) {
        const frame = buffer.subarray(0, newline); buffer = buffer.subarray(newline + 1);
        try {
          if (frame.length > MAX_FRAME) throw new Error("ACP frame exceeds 16 MiB");
          this.receive(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(frame)));
        } catch (error) { this.fail(new Error(`Invalid ACP stream: ${String(error)}`)); return; }
      }
      if (buffer.length > MAX_FRAME) this.fail(new Error("Unterminated ACP frame exceeds 16 MiB"));
    });
    this.child.stdout.on("end", () => {
      if (!this.closing) this.fail(new Error(`${buffer.length ? "Incomplete ACP frame at EOF" : "ACP stdout closed before process completion"}. ${this.stderr.toString("utf8")}`));
    });
  }
  private fail(error: Error) {
    if (this.failure) return;
    this.failure = error;
    for (const request of [...this.pending.values()]) request.reject(error);
    this.pending.clear();
    if (!this.closing) this.onFailure(error);
  }
  private write(frame: any) {
    if (this.failure || this.closing) return;
    this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...frame }) + "\n", error => { if (error) this.fail(error); });
  }
  private receive(frame: any) {
    if (!frame || Array.isArray(frame) || frame.jsonrpc !== "2.0") throw new Error("Expected JSON-RPC 2.0 object");
    if (typeof frame.method === "string") {
      if (Object.hasOwn(frame, "id")) {
        if (!(typeof frame.id === "string" || typeof frame.id === "number")) throw new Error("Invalid reverse request ID");
        const id = frame.id;
        if (frame.method !== "session/request_permission") {
          this.write({ id, error: { code: -32601, message: "Method not found" } }); return;
        }
        const p = frame.params;
        if (!this.sessionId || !this.inTurn || p?.sessionId !== this.sessionId || !p.toolCall || !Array.isArray(p.options) || !p.options.length || p.options.some((o: any) => typeof o.optionId !== "string" || typeof o.name !== "string" || !["allow_once", "allow_always", "reject_once", "reject_always"].includes(o.kind)) || new Set(p.options.map((o: any) => o.optionId)).size !== p.options.length) {
          this.write({ id, result: { outcome: { outcome: "cancelled" } } }); return;
        }
        if (this.reverseRequests.has(id)) throw new Error("Duplicate in-flight permission request ID");
        this.reverseRequests.add(id);
        void this.onPermission(p).then(outcome => this.write({ id, result: { outcome } }), () => this.write({ id, result: { outcome: { outcome: "cancelled" } } })).finally(() => this.reverseRequests.delete(id));
      } else if (frame.method === "session/update") {
        if (typeof frame.params?.sessionId !== "string" || !frame.params.sessionId.trim() || typeof frame.params?.update?.sessionUpdate !== "string") throw new Error("Invalid ACP session update");
        // session/new and housekeeping can share one stdout chunk: its await
        // continuation has not installed sessionId yet. Nothing is submitted.
        if (!this.sessionId) return;
        if (frame.params.sessionId !== this.sessionId) throw new Error("Mismatched ACP session update");
        this.onUpdate(frame.params.update);
      }
      return;
    }
    if (!(typeof frame.id === "string" || typeof frame.id === "number") || Object.hasOwn(frame, "result") === Object.hasOwn(frame, "error")) throw new Error("Invalid response envelope");
    const request = this.pending.get(frame.id);
    if (!request) return; // A late timed-out control is not another turn's response.
    if (frame.error) {
      if (typeof frame.error.code !== "number" || typeof frame.error.message !== "string") throw new Error("Invalid RPC error");
      request.reject(new RpcError(frame.error.code, frame.error.message));
    } else request.resolve(frame.result);
  }
  request(method: string, params: any, signal?: AbortSignal, control = true): Promise<any> {
    if (this.failure || this.closing) return Promise.reject(this.failure ?? new Error("ACP peer is closing"));
    signal?.throwIfAborted();
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const clean = () => { clearTimeout(timer); signal?.removeEventListener("abort", abort); this.pending.delete(id); };
      const fail = (error: Error) => { clean(); reject(error); };
      const abort = () => fail(signal?.reason instanceof Error ? signal.reason : new Error("ACP request cancelled"));
      this.pending.set(id, { resolve: value => { clean(); resolve(value); }, reject: fail });
      signal?.addEventListener("abort", abort, { once: true });
      if (control) timer = setTimeout(() => fail(new Error(`ACP ${method} control timed out after 30 seconds`)), 30_000);
      this.write({ id, method, params });
    });
  }
  async initialize(cwd: string, model: string, signal: AbortSignal) {
    const init = await this.request("initialize", { protocolVersion: 1, clientInfo: { name: "pi-agy-review", version: "1.0.0" }, clientCapabilities: {} }, signal);
    if (init?.protocolVersion !== 1) throw new Error("AGY did not negotiate ACP v1");
    const session = await this.request("session/new", { cwd, mcpServers: [] }, signal);
    if (typeof session?.sessionId !== "string" || !session.sessionId.trim()) throw new Error("Missing ACP session ID");
    this.sessionId = session.sessionId;
    if (!Array.isArray(session.models?.availableModels) || session.models.availableModels.filter((m: any) => m.modelId === model).length !== 1) throw new Error(`Exact model is not advertised: ${model}`);
    let options = session.configOptions;
    const unique = (category: string) => {
      const found = options?.filter((o: any) => o.category === category && o.type === "select");
      if (found?.length !== 1 || typeof found[0].id !== "string" || !Array.isArray(found[0].options)) throw new Error(`Missing/ambiguous AGY ${category} configuration`);
      return found[0];
    };
    const family = unique("model"), thinking = unique("thought_level");
    // AGY 1.5.28 advertises physical IDs alongside split family/thinking options.
    const choices = family.options.flatMap((f: any) => thinking.options.filter((t: any) => `${f.value}-${t.value}` === model).map((t: any) => [f.value, t.value]));
    if (choices.length !== 1) throw new Error(`Unsupported advertised model ${model}: require a family-plus-thinking ID uniquely mappable to split configuration; family-only/orchestrator IDs are unsupported`);
    for (const [category, value] of [["model", choices[0][0]], ["thought_level", choices[0][1]]]) {
      const option = unique(category);
      if (option.currentValue === value) continue;
      const result = await this.request("session/set_config_option", { sessionId: this.sessionId, configId: option.id, value }, signal);
      options = result?.configOptions;
      if (unique(category).currentValue !== value) throw new Error(`AGY did not confirm requested ${category}`);
    }
    if (unique("model").currentValue !== choices[0][0] || unique("thought_level").currentValue !== choices[0][1]) throw new Error("AGY changed model while confirming thinking level");
  }
  async prompt(text: string, signal?: AbortSignal) {
    if (!this.sessionId || this.inTurn) throw new Error("ACP conversation is not idle/initialized");
    this.inTurn = true;
    this.turn = this.request("session/prompt", { sessionId: this.sessionId, prompt: [{ type: "text", text }] }, signal, false);
    try {
      const result = await this.turn;
      if (typeof result?.stopReason !== "string") throw new Error("ACP prompt response lacks stopReason");
      return result.stopReason as string;
    } finally { this.inTurn = false; }
  }
  close(): Promise<void> {
    if (this.closing) return this.closing;
    this.closing = (async () => {
      for (const pending of [...this.pending.values()]) pending.reject(new Error("ACP peer closed"));
      const kill = (signal: NodeJS.Signals) => {
        try { if (process.platform !== "win32" && this.child.pid) process.kill(-this.child.pid, signal); else this.child.kill(signal); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; }
      };
      if (this.ended) { if (process.platform !== "win32") kill("SIGKILL"); return; }
      const terminate = setTimeout(() => kill("SIGTERM"), 1000);
      const force = setTimeout(() => kill("SIGKILL"), 3000);
      this.child.stdin.end();
      try { await this.exited; } finally {
        clearTimeout(terminate); clearTimeout(force);
        // The leader can exit before ordinary tools in its owned process group.
        if (process.platform !== "win32") kill("SIGKILL");
      }
    })();
    return this.closing;
  }
  async stop() {
    if (this.sessionId && this.inTurn && !this.closing) {
      this.write({ method: "session/cancel", params: { sessionId: this.sessionId } });
      let timer: ReturnType<typeof setTimeout> | undefined;
      try { await Promise.race([this.turn?.catch(() => {}), new Promise(resolve => { timer = setTimeout(resolve, 2000); })]); }
      finally { clearTimeout(timer); }
    }
    await this.close();
  }
}
