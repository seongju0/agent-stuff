// Actual SQLite and Pi SDK caller flow. Only native UI and model transport are synthetic.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { spawn, execFileSync } from "node:child_process";
import { access, copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
const packageRoot = process.env.PI_TEST_PACKAGE_ROOT ?? join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "@earendil-works/pi-coding-agent");
const requireSdk = createRequire(join(packageRoot, "package.json"));
const { createJiti } = requireSdk("jiti");
const jiti = createJiti(import.meta.url, { alias: { typebox: requireSdk.resolve("typebox"), "typebox/value": requireSdk.resolve("typebox/value") } });
const { OrchestrationStore } = await jiti.import("../store.ts");
if (process.argv[2] === "race") {
  const [agentDir, actor, input] = process.argv.slice(3).map(JSON.parse);
  process.send({ ready: true });
  process.once("message", () => {
    try { process.send({ ok: true, value: new OrchestrationStore(agentDir).mutate(input, actor, true) }); }
    catch (e) { process.send({ ok: false, code: e.code }); }
    process.disconnect();
  });
} else {
  const scratch = await mkdtemp(join(tmpdir(), "pi-orchestration-test-"));
  const oldEnv = { HOME: process.env.HOME, PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR };
  const agentDir = join(scratch, "agent"), cwd = join(scratch, "cwd"), home = join(scratch, "home");
  await Promise.all([agentDir, cwd, home].map(path => mkdir(path)));
  process.env.HOME = home; process.env.PI_CODING_AGENT_DIR = agentDir;
  const sdk = await import(pathToFileURL(join(packageRoot, "dist/index.js")));
  const { validateToolArguments } = await import(pathToFileURL(join(packageRoot, "node_modules/@earendil-works/pi-ai/dist/utils/validation.js")));
  const { createAgentSessionServices, createAgentSessionFromServices, createAgentSessionRuntime } = await import(pathToFileURL(join(packageRoot, "dist/core/agent-session-runtime.js")));
  const { AssistantMessageEventStream } = await import(pathToFileURL(join(packageRoot, "node_modules/@earendil-works/pi-ai/dist/utils/event-stream.js")));
  const settingsManager = sdk.SettingsManager.inMemory({ cacheWarming: "off", compaction: { enabled: false }, retry: { enabled: false } });
  const modelRuntime = await sdk.ModelRuntime.create({ authPath: join(agentDir, "auth.json"), modelsPath: null, modelsStorePath: join(agentDir, "models-store.json"), allowModelNetwork: false });
  await modelRuntime.setRuntimeApiKey("anthropic", "synthetic-local-test-only");
  const skillDir = join(scratch, "orchestrate"); await mkdir(skillDir);
  const skillBody = "---\nname: orchestrate\ndescription: Synthetic orchestration test skill.\n---\nORCHESTRATION_SKILL_BODY_TEST.\n";
  await writeFile(join(skillDir, "SKILL.md"), skillBody);
  let editor = "human draft", choices = [], confirm = true, confirmGate, confirmEntered, activeGate, streamEntered;
  const notices = [], errors = [], calls = [];
  const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { resolve, promise }; };
  const ui = { notify: text => notices.push(text), setStatus() {}, setWidget() {}, getEditorText: () => editor, setEditorText: text => { editor = text; }, select: async () => choices.shift(), confirm: async () => { if (confirmGate) { confirmEntered.resolve(); return confirmGate.promise; } return confirm; } };
  let nextInput;
  let dispatchId = 0;
  let runtime;
  const servicesFactory = async options => {
    const services = await createAgentSessionServices({ cwd: options.cwd, agentDir, settingsManager, modelRuntime, resourceLoaderOptions: {
      noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true,
      additionalExtensionPaths: [join(import.meta.dirname, "../index.ts")], additionalSkillPaths: [skillDir],
    } });
    const result = await createAgentSessionFromServices({ services, sessionManager: options.sessionManager, sessionStartEvent: options.sessionStartEvent, model: modelRuntime.getModels("anthropic")[0], noTools: true });
    result.session.agent.streamFunction = (model, context) => {
      calls.push(structuredClone(context));
      const stream = new AssistantMessageEventStream();
      const input = nextInput; nextInput = undefined;
      const content = input ? [{ type: "toolCall", id: `orchestration-${++dispatchId}`, name: "orchestration", arguments: input }] : [{ type: "text", text: "Synthetic local response" }];
      const message = { role: "assistant", content, api: model.api, provider: model.provider, model: model.id, stopReason: input ? "toolUse" : "stop", timestamp: Date.now(), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } };
      const finish = () => { stream.push({ type: "done", reason: message.stopReason, message }); stream.end(); };
      if (activeGate) { streamEntered.resolve(); activeGate.promise.then(finish); } else finish();
      return stream;
    };
    return { ...result, services, diagnostics: services.diagnostics };
  };
  const manager = sdk.SessionManager.create(cwd, join(scratch, "sessions"), { id: "manager.test-1" });
  const initialId = manager.getSessionId();
  const store = new OrchestrationStore(agentDir);
  const exists = path => access(path).then(() => true, () => false);
  const errorCode = (fn, code) => assert.throws(fn, e => e.code === code);
  const bind = session => session.bindExtensions({ mode: "tui", uiContext: ui, onError: e => errors.push(e) });
  const call = async input => {
    const beforeDispatchId = dispatchId;
    nextInput = input;
    await runtime.session.prompt("Synthetic tool scenario");
    assert.equal(dispatchId, beforeDispatchId + 1, "Exactly one synthetic model call reaches the real tool dispatcher");
    const response = runtime.session.state.messages.findLast(m => m.role === "toolResult" && m.toolName === "orchestration");
    assert.ok(response, "Actual SDK dispatched orchestration");
    assert.equal(response.toolCallId, `orchestration-${dispatchId}`, "Read this call's result, never a historical response");
    if (response.isError) { const e = new Error(JSON.stringify(response)); e.code = (response.structuredContent ?? response.details)?.error?.code; e.response = response; throw e; }
    const data = response.structuredContent ?? response.details;
    assert.ok(data, JSON.stringify(response));
    validateToolArguments({ name: "orchestration-output", parameters: runtime.session.getToolDefinition("orchestration").outputSchema }, { id: "output", name: "orchestration-output", arguments: data });
    return data;
  };
  const nested = async (session, input, signal) => (await session.extensionRunner.createToolContext("synthetic-native-caller", signal).executeTool("orchestration", input, { signal })).result;
  const seedAssistant = session => {
    const model = modelRuntime.getModels("anthropic")[0];
    // Model-transport starting state only: keep the native journal unflushed.
    session.agent.state.messages = [...session.agent.state.messages, { role: "assistant", content: [{ type: "text", text: "Synthetic native caller transport fixture" }], api: model.api, provider: model.provider, model: model.id, stopReason: "stop", timestamp: Date.now(), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } }];
  };
  const pointers = () => runtime.session.sessionManager.getBranch().filter(e => e.type === "custom_message" && e.customType === "orchestration-context-v1");
  const role = () => JSON.parse(pointers().at(-1).content);
  const actor = sm => ({ sessionId: sm.getSessionId(), sessionFile: realpathSync(sm.getSessionFile()) });
  let revision = 1, relationshipId;
  const mutate = async fields => { const result = await call({ relationshipId, expectedRevision: revision, ...fields }); revision = result.revision; return result; };
  const reject = async (fields, code) => assert.rejects(call({ relationshipId, expectedRevision: revision, ...fields }), e => e.code === code);
  try {
    // An effective agent root may still be absent while a custom journal is durable.
    const originalFiles = await readdir(agentDir);
    const originalBytes = await Promise.all(originalFiles.map(name => readFile(join(agentDir, name))));
    const freshDir = join(scratch, "fresh-parent", "agent"), freshStore = new OrchestrationStore(freshDir);
    const freshManager = sdk.SessionManager.create(cwd, join(scratch, "fresh-sessions"));
    let freshRuntime;
    process.env.PI_CODING_AGENT_DIR = freshDir;
    try {
      freshRuntime = await createAgentSessionRuntime(servicesFactory, { cwd, agentDir: freshDir, sessionManager: freshManager });
      await bind(freshRuntime.session);
      await freshRuntime.session.prompt("Durable custom journal without an agent root");
      assert.equal(await exists(freshManager.getSessionFile()), true);
      assert.equal(await exists(freshDir), false);
      assert.deepEqual((await nested(freshRuntime.session, { action: "list", mineOnly: true })).structuredContent.result, []);
      assert.equal((await nested(freshRuntime.session, { action: "get", relationshipId: randomUUID() })).structuredContent.error.code, "not_found");
      await freshRuntime.session.prompt("Observe missing store with a durable actor");
      await freshRuntime.session.prompt("/orchestrate");
      assert.equal(freshManager.getBranch().filter(e => e.type === "custom_message" && e.customType === "orchestration-context-v1").length, 0);
      assert.equal(await exists(freshDir), false);
      const freshCreated = await nested(freshRuntime.session, { action: "create", title: "Confirmed fresh root" });
      assert.equal(freshCreated.structuredContent.revision, 1);
      assert.equal(freshStore.read({ action: "list" }, null).result[0].id, freshCreated.structuredContent.relationshipId);
      assert.equal(freshStore.path, join(realpathSync(freshDir), "orchestration", "relationships.sqlite"));
      assert.equal((await stat(freshDir)).mode & 0o777, 0o700);
    } finally {
      process.env.PI_CODING_AGENT_DIR = agentDir;
      await freshRuntime?.dispose();
    }
    assert.deepEqual(await readdir(agentDir), originalFiles);
    assert.deepEqual(await Promise.all(originalFiles.map(name => readFile(join(agentDir, name)))), originalBytes);
    assert.equal(await exists(store.path), false);
    const callsBeforeMain = calls.length;
    runtime = await createAgentSessionRuntime(servicesFactory, { cwd, agentDir, sessionManager: manager });
    runtime.setRebindSession(bind); await bind(runtime.session);
    assert.ok(runtime.session.getToolDefinition("orchestration"));
    assert.equal(runtime.session.getToolDefinition("orchestration").executionMode, "sequential");
    console.log("T1: public persistence and passive reads");
    // Give the public nested-tool dispatcher a synthetic transport-side caller,
    // without creating a conversation entry or forcing the native journal flush.
    seedAssistant(runtime.session);
    const unflushed = await nested(runtime.session, { action: "create", title: "Not durable" });
    assert.equal(unflushed.structuredContent?.error?.code, "session_not_durable", JSON.stringify(unflushed));
    manager.appendCustomEntry("synthetic-fixture", { reference: "custom-only is not a user flush" });
    const customOnly = await nested(runtime.session, { action: "create", title: "Still not durable" });
    assert.equal(customOnly.structuredContent.error.code, "session_not_durable");
    // T1: passive command and unflushed/memory actor lookup do not create stores or journals.
    await runtime.session.prompt("/orchestrate");
    assert.equal(calls.length, callsBeforeMain); assert.equal(await exists(store.path), false); assert.equal(await exists(manager.getSessionFile()), false);
    errorCode(() => store.read({ action: "get", relationshipId: randomUUID() }, null), "not_found");
    assert.equal(await exists(join(agentDir, "orchestration")), false);
    const memoryRuntime = await createAgentSessionRuntime(servicesFactory, { cwd, agentDir, sessionManager: sdk.SessionManager.inMemory(cwd) });
    try {
      await bind(memoryRuntime.session);
      seedAssistant(memoryRuntime.session);
      assert.deepEqual((await nested(memoryRuntime.session, { action: "list", mineOnly: true })).structuredContent.result, []);
      assert.equal((await nested(memoryRuntime.session, { action: "create", title: "Memory only" })).structuredContent.error.code, "session_not_durable");
      await memoryRuntime.session.prompt("Memory-only synthetic user");
      assert.equal(memoryRuntime.session.sessionManager.getBranch().filter(e => e.type === "custom_message" && e.customType === "orchestration-context-v1").length, 0);
      assert.equal(await exists(store.path), false);
      memoryRuntime.session.sessionManager.appendCustomMessageEntry("orchestration-context-v1", JSON.stringify({ actor: { sessionId: "copied.owner", sessionFile: "/reference/copied.jsonl" }, relationships: [{ relationshipId: randomUUID(), revision: 1, managerGeneration: 1, contextProjectId: null }] }), false);
      await memoryRuntime.session.prompt("Clear copied role without a durable binding");
      const supersession = JSON.parse(memoryRuntime.session.sessionManager.getBranch().findLast(e => e.type === "custom_message" && e.customType === "orchestration-context-v1").content);
      assert.equal(supersession.actor, null); assert.deepEqual(supersession.relationships, []);
    } finally { await memoryRuntime.dispose(); }
    // Normal SDK turn starts with an unflushed journal and must not emit an unavailable pointer.
    await runtime.session.prompt("First synthetic user flush");
    assert.equal(pointers().length, 0);
    assert.equal(await exists(manager.getSessionFile()), true);
    assert.deepEqual((await call({ action: "list", mineOnly: true })).result, []);
    confirm = false;
    await assert.rejects(call({ action: "create", title: "Declined" }), e => e.code === "cancelled");
    assert.equal(await exists(store.path), false);
    const headlessRuntime = await createAgentSessionRuntime(servicesFactory, { cwd, agentDir, sessionManager: sdk.SessionManager.open(manager.getSessionFile()) });
    try {
      await headlessRuntime.session.bindExtensions({ mode: "print", onError: e => errors.push(e) });
      const headless = await nested(headlessRuntime.session, { action: "create", title: "No model-only role grant" });
      assert.equal(headless.structuredContent.error.code, "confirmation_unavailable");
      assert.equal(await exists(store.path), false);
    } finally { await headlessRuntime.dispose(); }
    confirm = true;
    const project = randomUUID();
    const created = await call({ action: "create", title: "Coordination only", contextProjectId: project });
    relationshipId = created.relationshipId; assert.equal(created.revision, 1);
    assert.equal((await stat(store.path)).mode & 0o777, 0o600);
    assert.equal((await stat(join(agentDir, "orchestration"))).mode & 0o777, 0o700);
    assert.equal((new OrchestrationStore(agentDir).read({ action: "get", relationshipId }, actor(manager))).result.contextProjectId, project);
    await runtime.session.prompt("Observe manager pointer");
    assert.equal(role().relationships[0].relationshipId, relationshipId);
    const count = pointers().length;
    await runtime.session.prompt("Dedupe effective pointer"); assert.equal(pointers().length, count);
    manager.appendCompaction("Synthetic summary without pointer", null, 1000); runtime.session.refreshContext();
    await runtime.session.prompt("Reinject pointer after compaction"); assert.equal(pointers().length, count + 1);
    await runtime.session.sendCustomMessage({ customType: "synthetic-report", content: "Reference notification", display: true }, { triggerTurn: true });
    assert.equal(role().relationships[0].revision, revision);
    console.log("T5: provenance, references and pagination");
    // T5: immutable worker/assignment provenance and explicit ownership overrides.
    const binding = { kind: "native_subagent", parentSessionId: "original.parent", childId: "child-1" };
    const worker = (await mutate({ action: "upsert_worker", name: "Planner", binding })).result.workerId;
    const override = randomUUID();
    const assignment = (await mutate({ action: "upsert_assignment", workerId: worker, title: "Bounded plan", contextProjectId: override, returnTerminalId: "remote/t1", nativeTaskSessionId: "native.owner", nativeTaskId: "71" })).result.assignmentId;
    const assignmentBefore = store.read({ action: "get", relationshipId, section: "assignments" }, null).result[0];
    const reorderedWorker = await mutate({ action: "upsert_worker", workerId: worker, binding: { childId: "child-1", parentSessionId: "original.parent", kind: "native_subagent" } });
    assert.equal(reorderedWorker.result.bindingVersion, assignmentBefore.workerBindingVersion);
    const reboundWorker = await mutate({ action: "upsert_worker", workerId: worker, binding: { kind: "pi_session", piSessionId: "replacement.worker", sessionFile: "/explicit/reference.jsonl" }, status: "retired" });
    assert.equal(reboundWorker.result.bindingVersion, assignmentBefore.workerBindingVersion + 1);
    assert.deepEqual(store.read({ action: "get", relationshipId, section: "assignments" }, null).result[0], assignmentBefore);
    assert.equal(assignmentBefore.contextProjectId, override); assert.deepEqual(assignmentBefore.workerBindingSnapshot, binding);
    await reject({ action: "upsert_assignment", workerId: worker, title: "Not active" }, "invalid_request");
    await mutate({ action: "upsert_assignment", assignmentId: assignment, nativeTaskSessionId: null, nativeTaskId: null, returnTerminalId: "remote/t2", status: "closed" });
    const changedAssignment = store.read({ action: "get", relationshipId, section: "assignments" }, null).result[0];
    assert.equal(changedAssignment.nativeTaskSessionId, null); assert.equal(changedAssignment.nativeTaskId, null);
    assert.equal(changedAssignment.initialReturnTerminalId, "remote/t1"); assert.equal(changedAssignment.currentReturnTerminalId, "remote/t2");
    await reject({ action: "upsert_assignment", assignmentId: assignment, workerId: worker }, "immutable_field");
    await reject({ action: "upsert_assignment", assignmentId: assignment, nativeTaskId: "alone" }, "invalid_request");
    await mutate({ action: "upsert_worker", workerId: worker, status: "active" });
    const source = { kind: "native_subagent_run", parentSessionId: "original.parent", childId: "child-1", runId: "run-1", resultPath: "/missing/result.md" };
    const report = (await mutate({ action: "record_report", assignmentId: assignment, source })).result.reportRefId;
    await reject({ action: "review_report", reportRefId: report, disposition: "accepted" }, "invalid_request");
    await mutate({ action: "review_report", reportRefId: report, markBodyRead: true, disposition: "accepted", note: "Manager assertion only" });
    const reportsBefore = store.read({ action: "get", relationshipId, section: "reports" }, null).result;
    const duplicate = await call({ action: "record_report", relationshipId, expectedRevision: 1, assignmentId: assignment, source: { resultPath: "/missing/result.md", runId: "run-1", childId: "child-1", parentSessionId: "original.parent", kind: "native_subagent_run" } });
    assert.equal(duplicate.duplicate, true); assert.equal(duplicate.revision, revision);
    assert.deepEqual(store.read({ action: "get", relationshipId, section: "reports" }, null).result, reportsBefore);
    await reject({ action: "record_report", assignmentId: assignment, source: { ...source, resultPath: "/other.md" } }, "reference_conflict");
    for (const canonical of [
      { kind: "transport_file", path: "/missing/CaseSensitiveBody.md", sha256: "a".repeat(64) },
      { kind: "context_document", projectId: "a1234567-abcd-4abc-8abc-abcdef123456", artifactId: "b1234567-abcd-4abc-8abc-abcdef123456", version: "artifacts/CaseSensitive-V1.md" },
    ]) {
      const uppercase = canonical.kind === "transport_file" ? { ...canonical, sha256: canonical.sha256.toUpperCase() } : { ...canonical, projectId: canonical.projectId.toUpperCase(), artifactId: canonical.artifactId.toUpperCase() };
      const recorded = await mutate({ action: "record_report", assignmentId: assignment, source: uppercase });
      await mutate({ action: "review_report", reportRefId: recorded.result.reportRefId, markBodyRead: true, disposition: "accepted", note: "Keep review on case-only retry" });
      const reviewed = store.read({ action: "get", relationshipId, section: "reports" }, null).result;
      assert.deepEqual(reviewed.find(r => r.id === recorded.result.reportRefId).source, canonical);
      const caseRetry = await call({ action: "record_report", relationshipId, expectedRevision: 1, assignmentId: assignment, source: canonical });
      assert.equal(caseRetry.duplicate, true); assert.equal(caseRetry.revision, revision); assert.equal(caseRetry.result.reportRefId, recorded.result.reportRefId);
      assert.deepEqual(store.read({ action: "get", relationshipId, section: "reports" }, null).result, reviewed);
    }
    await mutate({ action: "record_report", assignmentId: assignment, source: { kind: "transport_file", path: "/missing/CaseSensitiveBody.md", sha256: "b".repeat(64) } });
    for (const [sessionId, sessionFile] of [["origin.session", "/reference/origin.jsonl"], ["fork.session", "/reference/fork.jsonl"], ["origin.session", "/reference/copy.jsonl"]]) await mutate({ action: "record_report", assignmentId: assignment, source: { kind: "pi_journal_entry", sessionId, sessionFile, entryId: "copied-entry" } });
    const second = await call({ action: "create", title: "Other relationship" });
    const secondWorker = await call({ action: "upsert_worker", relationshipId: second.relationshipId, expectedRevision: 1, name: "Other" });
    await reject({ action: "upsert_assignment", workerId: secondWorker.result.workerId, title: "Wrong relationship" }, "not_found");
    await assert.rejects(call({ action: "record_report", relationshipId: second.relationshipId, expectedRevision: 2, assignmentId: assignment, source }), e => e.code === "not_found");
    const page = await call({ action: "get", relationshipId, section: "reports", limit: 1 }); assert.equal(page.nextOffset, 1);
    assert.equal(page.relationship.title, "Coordination only"); assert.equal(page.relationship.contextProjectId, project);
    assert.equal(page.relationship.revision, page.revision);
    await mutate({ action: "upsert_worker", workerId: worker, name: "Planner renamed" });
    await reject({ action: "get", section: "reports", offset: 1, expectedRevision: page.revision }, "cursor_reset");
    await reject({ action: "update_binding" }, "invalid_request");
    await reject({ action: "update_binding", expectedSessionFile: manager.getSessionFile() }, "invalid_request");
    await reject({ action: "update_binding", expectedSessionFile: manager.getSessionFile(), status: "closed" }, "invalid_request");
    console.log("T3: skill discovery and command dispatch");
    // T3: public discovery, prepare is passive; one actual expanded turn; busy does not queue.
    const callsBeforePrepare = calls.length;
    choices = ["Prepare skill prompt"]; confirm = false; await runtime.session.prompt("/orchestrate");
    assert.equal(editor, "human draft"); assert.equal(calls.length, callsBeforePrepare);
    choices = ["Prepare skill prompt"]; confirm = true; await runtime.session.prompt("/orchestrate");
    assert.equal(editor, "/skill:orchestrate "); assert.equal(calls.length, callsBeforePrepare);
    const finished = deferred(); const unsubscribe = runtime.session.subscribe(e => { if (e.type === "agent_settled") finished.resolve(); });
    await runtime.session.prompt("/orchestrate explicit mandate"); await finished.promise; unsubscribe();
    assert.equal(calls.length, callsBeforePrepare + 1);
    assert.match(JSON.stringify(calls.at(-1).messages), /ORCHESTRATION_SKILL_BODY_TEST/);
    assert.match(JSON.stringify(calls.at(-1).messages), /explicit mandate/);
    activeGate = deferred(); streamEntered = deferred(); const active = runtime.session.prompt("Hold model transport"); await streamEntered.promise;
    const busyCount = calls.length; await runtime.session.prompt("/orchestrate no queue"); assert.equal(calls.length, busyCount);
    activeGate.resolve(); activeGate = undefined; await active;
    await rm(join(skillDir, "SKILL.md")); await runtime.session.reload();
    const missingCalls = calls.length; editor = "preserve missing-skill draft";
    await runtime.session.prompt("/orchestrate missing skill");
    choices = ["Prepare skill prompt"]; await runtime.session.prompt("/orchestrate");
    assert.equal(calls.length, missingCalls); assert.equal(editor, "preserve missing-skill draft");
    assert.ok(notices.some(text => text.includes("skill:orchestrate")), "Missing skill produces actionable discovery feedback");
    await writeFile(join(skillDir, "SKILL.md"), skillBody); await runtime.session.reload();
    console.log("T4: actual SDK lifecycle and role transitions");
    // T4: actual tree/new/fork/resume/reload, same-ID relocation and stale confirmation.
    const firstUser = manager.getBranch().find(e => e.type === "message" && e.message.role === "user");
    await runtime.session.navigateTree(firstUser.id, { summarize: false });
    assert.equal(runtime.session.sessionManager.getSessionId(), initialId);
    assert.equal((await call({ action: "list", mineOnly: true })).result.length, 2);
    const originalFile = realpathSync(manager.getSessionFile());
    const ownedForkPoint = runtime.session.sessionManager.getLeafId();
    await runtime.fork(ownedForkPoint, { position: "at" });
    await runtime.session.prompt("Fork must supersede copied role");
    assert.deepEqual(role().relationships, []);
    assert.notEqual(role().actor.sessionId, initialId);
    await runtime.switchSession(originalFile);
    const moved = sdk.SessionManager.forkFrom(originalFile, cwd, join(scratch, "moved-sessions"));
    await runtime.switchSession(moved.getSessionFile());
    assert.deepEqual((await call({ action: "list", mineOnly: true })).result, []);
    await runtime.switchSession(originalFile);
    confirmGate = deferred(); confirmEntered = deferred();
    // Replacement waits for model runs. A programmatic nested call through the
    // real dispatcher can instead remain in native UI while the runtime replaces.
    const pending = nested(runtime.session, { action: "create", title: "Stale dialog" });
    await confirmEntered.promise; await runtime.newSession(); confirmGate.resolve(true);
    assert.equal((await pending).structuredContent.error.code, "stale_session"); confirmGate = undefined;
    assert.equal(store.read({ action: "list" }, null).result.length, 2);
    await runtime.session.prompt("New session pointer"); assert.equal(pointers().length, 0);
    const forkPoint = runtime.session.sessionManager.getBranch().find(e => e.type === "message" && e.message.role === "user");
    await runtime.fork(forkPoint.id, { position: "at" });
    assert.deepEqual((await call({ action: "list", mineOnly: true })).result, []);
    await runtime.switchSession(originalFile); await runtime.session.reload();
    assert.equal((await call({ action: "list", mineOnly: true })).result.length, 2);
    for (const boundary of ["abort", "reload"]) {
      confirmGate = deferred(); confirmEntered = deferred();
      const controller = new AbortController();
      const operation = nested(runtime.session, { action: "create", title: "Must not commit" }, controller.signal);
      await confirmEntered.promise;
      if (boundary === "abort") controller.abort(); else await runtime.session.reload();
      confirmGate.resolve(true);
      assert.equal((await operation).structuredContent.error.code, boundary === "abort" ? "cancelled" : "stale_session"); confirmGate = undefined;
      assert.equal(store.read({ action: "list" }, null).result.length, 2);
    }
    const relocatedPath = join(scratch, "relocated.jsonl"); await copyFile(originalFile, relocatedPath);
    const relocated = realpathSync(relocatedPath);
    await runtime.switchSession(relocated);
    await reject({ action: "update_binding", managerTerminalId: "hint" }, "locator_mismatch");
    await mutate({ action: "update_binding", expectedSessionFile: originalFile });
    assert.equal(store.read({ action: "get", relationshipId }, null).result.managerGeneration, 1);
    const oldActor = { sessionId: initialId, sessionFile: relocated };
    await runtime.newSession(); await runtime.session.prompt("Replacement manager durable flush");
    const replacement = actor(runtime.session.sessionManager);
    await mutate({ action: "transfer", expectedFromManagerSessionId: oldActor.sessionId, expectedFromSessionFile: oldActor.sessionFile, reason: "Explicit replacement" });
    errorCode(() => store.mutate({ action: "upsert_worker", relationshipId, expectedRevision: revision, name: "stale" }, oldActor), "not_owner");
    await mutate({ action: "record_report", assignmentId: assignment, source: { kind: "context_document", projectId: project, artifactId: randomUUID(), version: "opaque-pin" } });
    assert.equal(store.read({ action: "get", relationshipId, section: "assignments" }, null).result[0].issuedByGeneration, 1);
    assert.equal(role().relationships[0].managerGeneration, 2);
    console.log("T2: two-process transactions and contention");
    // T2: actual two-process contention, transfer-vs-old writer and same-owner revision races.
    const race = async (actors, requests) => {
      const children = actors.map((a, i) => spawn(process.execPath, [import.meta.filename, "race", JSON.stringify(agentDir), JSON.stringify(a), JSON.stringify(requests[i])], { env: process.env, stdio: ["ignore", "ignore", "inherit", "ipc"] }));
      // Register exits before either process can finish; a fast first writer must
      // not leave the parent waiting for an already-emitted exit event.
      const exits = children.map(child => new Promise(resolve => { child.once("exit", code => resolve(code)); child.once("error", () => resolve(-1)); }));
      try {
        await Promise.all(children.map(child => new Promise((resolve, reject) => { child.once("message", resolve); child.once("error", reject); })));
        const results = children.map(child => new Promise((resolve, reject) => { child.once("message", resolve); child.once("error", reject); }));
        for (const child of children) child.send("go");
        const values = await Promise.all(results);
        assert.deepEqual(await Promise.all(exits), [0, 0]);
        assert.equal(values.filter(v => v.ok).length, 1);
        assert.ok(values.filter(v => !v.ok).every(v => ["store_busy", "revision_conflict", "not_owner"].includes(v.code)), JSON.stringify(values));
        return values;
      } finally {
        for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill();
        await Promise.allSettled(exits);
      }
    };
    let observed = revision;
    await race([replacement, replacement], [0, 1].map(i => ({ action: "upsert_worker", relationshipId, expectedRevision: observed, name: `Race ${i}` })));
    revision = store.read({ action: "get", relationshipId }, null).revision; assert.equal(revision, observed + 1);
    errorCode(() => store.mutate({ action: "upsert_worker", relationshipId, expectedRevision: observed, name: "No overwrite" }, replacement), "revision_conflict");
    const future = { sessionId: "future.manager", sessionFile: "/explicit/future.jsonl" };
    observed = revision;
    const transferRequest = { action: "transfer", relationshipId, expectedRevision: observed, expectedFromManagerSessionId: replacement.sessionId, expectedFromSessionFile: replacement.sessionFile, reason: "Race handoff" };
    const oldRequest = { action: "upsert_worker", relationshipId, expectedRevision: observed, name: "Before handoff" };
    const outcomes = await race([replacement, future], [oldRequest, transferRequest]);
    revision = store.read({ action: "get", relationshipId }, null).revision;
    if (outcomes[0].ok) { errorCode(() => store.mutate(transferRequest, future, true), "revision_conflict"); }
    else { errorCode(() => store.mutate(oldRequest, replacement), "not_owner"); }
    // Immediate busy, rollback, raw composite foreign keys, invalid markers and malformed rows.
    const db = new DatabaseSync(store.path); db.exec("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE");
    const t = performance.now(); errorCode(() => store.mutate({ ...oldRequest, expectedRevision: revision }, replacement), "store_busy"); assert.ok(performance.now() - t < 1000); db.exec("ROLLBACK");
    const currentActor = outcomes[0].ok ? replacement : future;
    const before = store.read({ action: "get", relationshipId }, null);
    errorCode(() => store.mutate({ action: "upsert_worker", relationshipId, expectedRevision: revision, name: "Planner renamed" }, currentActor), "name_conflict");
    assert.deepEqual(store.read({ action: "get", relationshipId }, null), before);
    assert.throws(() => db.prepare("UPDATE assignments SET worker_id=? WHERE id=?").run(secondWorker.result.workerId, assignment), /FOREIGN KEY/);
    db.close();
    // Whole-record bounds include the canonical identity, not just individual fields.
    errorCode(() => store.mutate({ action: "record_report", relationshipId, expectedRevision: revision, assignmentId: assignment, source: { kind: "external_ref", uri: `https://example.test/${"u".repeat(4000)}`, revision: "r".repeat(4000) } }, currentActor), "payload_too_large");
    assert.equal(store.read({ action: "get", relationshipId }, null).revision, revision);
    // Byte-bounded continuation must neither skip nor repeat large valid sources.
    for (let i = 0; i < 8; i++) revision = store.mutate({ action: "record_report", relationshipId, expectedRevision: revision, assignmentId: assignment, source: { kind: "external_ref", uri: `https://example.test/${"u".repeat(3000)}`, revision: `${i}${"r".repeat(3000)}` } }, currentActor).revision;
    const largePage = store.read({ action: "get", relationshipId, section: "reports", limit: 50 }, null);
    assert.ok(largePage.nextOffset > 0 && largePage.result.length < 16);
    assert.ok(Buffer.byteLength(JSON.stringify(largePage)) <= 32768);
    const allRefs = [...largePage.result]; let continuation = largePage.nextOffset;
    while (continuation !== undefined) {
      const next = store.read({ action: "get", relationshipId, section: "reports", offset: continuation, expectedRevision: revision, limit: 50 }, null);
      assert.ok(Buffer.byteLength(JSON.stringify(next)) <= 32768); allRefs.push(...next.result); continuation = next.nextOffset;
    }
    assert.equal(new Set(allRefs.map(r => r.id)).size, allRefs.length);
    assert.equal(allRefs.length, 16);
    const stable = store.read({ action: "get", relationshipId }, null);
    errorCode(() => store.mutate({ action: "upsert_worker", relationshipId, expectedRevision: revision, name: "unknown actor field", actor: currentActor }, currentActor), "invalid_request");
    errorCode(() => store.mutate({ action: "upsert_worker", relationshipId, expectedRevision: revision, name: "x".repeat(66000) }, currentActor), "payload_too_large");
    errorCode(() => store.mutate({ action: "upsert_worker", relationshipId, expectedRevision: revision, name: "bad JSON", status: undefined }, currentActor), "invalid_request");
    errorCode(() => store.mutate({ action: "upsert_worker", relationshipId, expectedRevision: revision, name: "two\u2028lines" }, currentActor), "invalid_request");
    errorCode(() => store.mutate({ action: "upsert_worker", relationshipId, expectedRevision: Number.MAX_SAFE_INTEGER + 1, name: "overflow" }, currentActor), "invalid_request");
    errorCode(() => store.mutate({ action: "record_report", relationshipId, expectedRevision: revision, assignmentId: assignment, source: { kind: "external_ref", uri: "https://name:secret@example.test", revision: "1" } }, currentActor), "invalid_request");
    assert.deepEqual(store.read({ action: "get", relationshipId }, null), stable);
    const closed = store.mutate({ action: "update_binding", relationshipId, expectedRevision: revision, status: "closed" }, currentActor); revision = closed.revision;
    for (const input of [oldRequest, transferRequest, { action: "upsert_assignment", assignmentId: assignment, title: "after close" }, { action: "record_report", assignmentId: assignment, source }, { action: "review_report", reportRefId: report, markBodyRead: true }, { action: "update_binding", managerTerminalId: "hint" }]) errorCode(() => store.mutate({ ...input, relationshipId, expectedRevision: revision }, currentActor, true), "relationship_closed");
    assert.equal(store.read({ action: "get", relationshipId }, null).result.status, "closed");
    const bytesBeforeRead = await readFile(store.path); store.read({ action: "get", relationshipId, section: "history" }, null); assert.deepEqual(await readFile(store.path), bytesBeforeRead);
    for (let i = 0; i < 35; i++) store.mutate({ action: "create", title: "界".repeat(300) }, replacement, true);
    const listPage = store.read({ action: "list", mineOnly: true, status: "active", limit: 50 }, replacement);
    assert.ok(listPage.nextAfterId); assert.ok(Buffer.byteLength(JSON.stringify(listPage)) <= 32768);
    const listRemainder = store.read({ action: "list", mineOnly: true, status: "active", limit: 50, afterId: listPage.nextAfterId }, replacement);
    assert.equal(new Set([...listPage.result, ...listRemainder.result].map(r => r.id)).size, 35);
    await runtime.session.prompt("Bound pointer, not a full roster");
    assert.equal(role().count, 35); assert.equal(role().truncated, true);
    assert.ok(Buffer.byteLength(pointers().at(-1).content) <= 4096);
    const exclusive = new DatabaseSync(store.path);
    try {
      exclusive.exec("BEGIN EXCLUSIVE"); await runtime.session.prompt("Do not reuse cached roles while store is unavailable");
      assert.equal(role().unavailable, true); assert.deepEqual(role().relationships, []);
    } finally { exclusive.exec("ROLLBACK"); exclusive.close(); }
    await runtime.session.prompt("Restore current role references after lock release"); assert.equal(role().count, 35);
    const emptyDir = join(scratch, "empty"); await mkdir(join(emptyDir, "orchestration"), { recursive: true });
    const emptyStore = new OrchestrationStore(emptyDir); await writeFile(emptyStore.path, "");
    errorCode(() => emptyStore.read({ action: "list" }, null), "store_invalid_schema");
    assert.equal((await readFile(emptyStore.path)).length, 0);
    assert.equal(emptyStore.mutate({ action: "create", title: "Explicit empty initialization" }, currentActor, true).revision, 1);
    for (const corrupt of ["markers", "shape", "row", "wal"]) {
      const dir = join(scratch, corrupt); await mkdir(join(dir, "orchestration"), { recursive: true }); const bad = new OrchestrationStore(dir); await copyFile(store.path, bad.path);
      const conn = new DatabaseSync(bad.path);
      if (corrupt === "markers") conn.exec("PRAGMA application_id=0");
      if (corrupt === "shape") conn.exec("CREATE TABLE unexpected (x)");
      if (corrupt === "row") conn.exec("UPDATE relationships SET title=char(10)");
      if (corrupt === "wal") conn.exec("PRAGMA journal_mode=WAL");
      conn.close();
      const beforeBytes = await readFile(bad.path);
      const domain = new DatabaseSync(bad.path, { readOnly: true });
      const beforeRows = domain.prepare("SELECT * FROM relationships ORDER BY id").all(); domain.close();
      errorCode(() => bad.read({ action: "list" }, null), "store_invalid_schema");
      assert.deepEqual(await readFile(bad.path), beforeBytes);
      const after = new DatabaseSync(bad.path, { readOnly: true });
      try { assert.deepEqual(after.prepare("SELECT * FROM relationships ORDER BY id").all(), beforeRows); } finally { after.close(); }
    }
    assert.deepEqual(errors, []);
    console.log("PASS: orchestration real SQLite + actual SDK tool/command/lifecycle flows; UI/model transport only stubbed; no services or user stores.");
  } finally {
    await runtime?.dispose();
    for (const [key, value] of Object.entries(oldEnv)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
    await rm(scratch, { recursive: true, force: true });
  }
}
