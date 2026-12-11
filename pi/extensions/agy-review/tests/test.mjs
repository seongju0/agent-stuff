// Run: node pi/extensions/agy-review/tests/test.mjs
// Real installed Pi registration/schema, ACP subprocess and private filesystem.
// Only AGY and terminal presentation are synthetic; never contacts real services.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink, chmod, stat, cp } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
const directory = dirname(fileURLToPath(import.meta.url));
const root = process.env.PI_TEST_PACKAGE_ROOT || join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), '@earendil-works/pi-coding-agent');
const { loadExtensions, createExtensionRuntime, clearExtensionCache } = await import(pathToFileURL(join(root, 'dist/core/extensions/loader.js')));
const { createEventBus } = await import(pathToFileURL(join(root, 'dist/core/event-bus.js')));
const { compile } = await import(pathToFileURL(join(root, 'node_modules/@earendil-works/pi-schema/dist/index.js')));
const scratch = await mkdtemp(join(tmpdir(), 'pi-agy-review-test-'));
const original = { ...process.env };
const instances = [];
let entries = 0;
async function until(check, description = 'condition', timeout = 6000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await check()) return; await delay(10); }
  throw new Error(`Timed out: ${description}`);
}
async function instance(cfg = {}, options = {}) {
  const cwd = join(scratch, `case-${instances.length}`); await mkdir(cwd);
  const projectId = randomUUID();
  await writeFile(join(cwd, 'fixture.json'), JSON.stringify({ projectId, ...cfg }));
  await writeFile(join(cwd, 'wire.jsonl'), '');
  const runtime = createExtensionRuntime();
  const state = { id: options.id ?? randomUUID(), branch: structuredClone(options.branch ?? []), reports: [], queue: [], busy: false, widgets: new Map([['subagent', 'native-untouched']]), statuses: [], dialogs: [] };
  runtime.appendEntry = (customType, data) => state.branch.push({ type: 'custom', customType, id: `entry-${++entries}`, data: structuredClone(data) });
  const loaded = await loadExtensions([options.entry ?? join(directory, '../index.ts')], cwd, createEventBus(), runtime);
  assert.deepEqual(loaded.errors, []);
  const extension = loaded.extensions[0];
  assert.deepEqual([...extension.tools.keys()], ['agy_review']);
  const definition = extension.tools.get('agy_review').definition;
  assert.equal(definition.executionMode, 'sequential');
  const schema = compile(definition.parameters);
  const ctx = { mode: options.mode ?? 'tui', hasUI: options.hasUI ?? true, cwd,
    sessionManager: { getSessionId: () => state.id, getBranch: () => state.branch },
    // No use of parent's project trust as proof about the AGY target cwd.
    isProjectTrusted: () => { throw new Error('Parent trust must not be used as AGY target proof'); },
    ui: {
      setStatus: (key, text) => state.statuses.push({ key, text, entries: state.branch.filter(e => e.customType === 'agy-review-state').length }),
      setWidget: (key, value) => { assert.equal(key, 'agy-review'); if (value) state.widgets.set(key, value); else state.widgets.delete(key); },
      select: async (title, labels, options) => { state.dialogs.push({ title, labels, options }); return labels[0]; },
    },
  };
  const emit = async event => { for (const handler of extension.handlers.get(event.type) ?? []) await handler(event, ctx); };
  const record = async message => { state.branch.push({ type: 'custom_message', ...structuredClone(message) }); await emit({ type: 'message_end', message: { role: 'custom', ...message } }); };
  runtime.sendMessage = (message, options) => {
    if (message.details.resultPath) assert.match(readFileSync(message.details.resultPath, 'utf8'), /## Review answer/, 'full report is readable before notification');
    state.reports.push({ message: structuredClone(message), options }); if (state.busy) state.queue.push(message); else void record(message);
  };
  const call = async (params, signal) => definition.execute('call', params, signal, undefined, ctx);
  const logs = async () => (await readFile(join(cwd, 'wire.jsonl'), 'utf8')).split('\n').filter(Boolean).map(JSON.parse);
  const item = { state, ctx, call, emit, record, logs, cwd, projectId, runtime, schema, definition,
    spawn: (extra = {}, signal) => call({ action: 'spawn', name: 'fixture-review', cwd, target: 'TARGET_SECRET revision1', assignment: 'ASSIGNMENT_SECRET complete pinned body', permissions: 'AUTHORITY_SECRET review only', context: { mode: 'none' }, ...extra }, signal),
    async status(id) { return (await call({ action: 'status', ...(id ? { id } : {}) })).details; },
    async terminal(count = 1, timeout) { await until(() => state.reports.length >= count, 'terminal report queued', timeout); const report = state.reports[count - 1]; await until(async () => !(await this.status(report.message.details.reviewerId)).latest.delivery.includes('pending')); return report; },
    async drain() { for (const m of state.queue.splice(0)) await record(m); },
  };
  instances.push(item); await emit({ type: 'session_start', reason: 'startup' }); return item;
}
const frames = rows => rows.filter(r => r.direction === 'in').map(r => r.frame);
async function release(item) { const pid = (await item.logs()).find(r => r.stage === 'launch').pid; process.kill(pid, 'SIGUSR1'); }
async function gone(item) {
  for (const pid of new Set((await item.logs()).filter(r => r.stage === 'launch').map(r => r.pid))) await until(() => { try { process.kill(pid, 0); return false; } catch (e) { assert.equal(e.code, 'ESRCH'); return true; } }, `owned process ${pid} gone`);
}
async function close(item, id) { await item.call({ action: 'stop', id }); await gone(item); }
async function reportFile(item, report) { return readFile(report.message.details.resultPath, 'utf8'); }
function metadata(item) { return JSON.stringify(item.state.branch.filter(e => e.customType === 'agy-review-state')); }
const activity = item => item.state.statuses.filter(s => s.key === 'agy-review-ui-v1').map(s => JSON.parse(s.text));
const latestActivity = item => activity(item).at(-1)?.review;
try {
  process.env.HOME = join(scratch, 'home');
  process.env.PI_CODING_AGENT_DIR = join(scratch, 'agent');
  process.env.CONTEXT_SESSION_ID = 'SYNTHETIC-PARENT-CONTEXT-BINDING';
  process.env.PI_SESSION_ID = 'SYNTHETIC-PARENT-PI-BINDING';
  process.env.PI_SESSION_FILE = '/synthetic-parent-session-file';
  await mkdir(process.env.HOME); await mkdir(process.env.PI_CODING_AGENT_DIR);
  await mkdir(join(process.env.PI_CODING_AGENT_DIR, 'agy-reviews'), { mode: 0o755 });
  await chmod(join(process.env.PI_CODING_AGENT_DIR, 'agy-reviews'), 0o755);
  const bin = join(scratch, 'bin'); await mkdir(bin);
  await cp(join(directory, 'fake-agy.mjs'), join(bin, 'agy')); await chmod(join(bin, 'agy'), 0o700);
  process.env.PATH = `${bin}:${original.PATH}`;
  clearExtensionCache();
  process.env.HERDR_CHAT_AGY_REVIEW_UI_V1 = '1';
  delete process.env.PI_SUBAGENT;

  // Input/schema validation never launches or writes a hidden process.
  const invalid = await instance();
  assert.equal(invalid.schema.check({ action: 'wat' }), false);
  assert.equal(invalid.schema.check({ action: 'status', arbitrary: true }), false);
  assert.equal(invalid.schema.check({ action: 'spawn', context: { mode: 'none', unknown: true } }), false);
  const invalidInputs = [
    { action: 'wat' }, { action: 'stop' }, { action: 'send', id: randomUUID(), target: 'x', assignment: 'x' },
    { action: 'status', assignment: 'not allowed' }, { action: 'status', id: 'not-a-uuid' },
  ];
  for (const p of invalidInputs) await assert.rejects(invalid.call(p));
  for (const extra of [
    { id: randomUUID() }, { name: '\x1bunsafe' }, { name: 'x'.repeat(65) }, { cwd: 'relative' }, { target: ' ' }, { permissions: '' },
    { context: { mode: 'none', sources: [] } }, { context: { mode: 'none', projectId: randomUUID() } },
    { context: { mode: 'pinned', projectId: randomUUID(), sources: ['pin'] } }, { context: { mode: 'pinned', sources: [] } },
    { context: { mode: 'live' } }, { context: { mode: 'both', projectId: randomUUID() } },
    { context: { mode: 'pinned', sources: ['bad\nreference'] } }, { context: { mode: 'pinned', sources: ['x'.repeat(4097)] } },
    { context: { mode: 'pinned', sources: Array(33).fill('pin') } }, { unknown: true },
  ]) await assert.rejects(invalid.spawn(extra));
  assert.equal((await invalid.logs()).length, 0);
  for (const options of [{ mode: 'rpc', hasUI: false }, { mode: 'json', hasUI: false }, { mode: 'print', hasUI: false }, { hasUI: false }]) {
    const noUI = await instance({}, options); await assert.rejects(noUI.spawn(), /dialog-capable UI/); assert.equal((await noUI.logs()).length, 0); assert.deepEqual(activity(noUI), []);
  }
  const preAbort = await instance(); const pre = new AbortController();
  const unaccepted = preAbort.spawn({}, pre.signal); pre.abort(); await assert.rejects(unaccepted);
  assert.deepEqual(await preAbort.status(), []); assert.equal((await preAbort.logs()).length, 0);
  const abortedFiles = await readdir(join(process.env.PI_CODING_AGENT_DIR, 'agy-reviews'), { recursive: true });
  assert.deepEqual(abortedFiles.filter(path => path.startsWith(preAbort.state.id) && path.endsWith('-instructions.md')), [], 'unaccepted abort leaves no private instruction-body residue');
  const badCwd = await instance(); await assert.rejects(badCwd.spawn({ cwd: join(scratch, 'missing') })); assert.deepEqual(await badCwd.status(), []);

  // Optional RPC projection uses the actual owner/ACP lifecycle, not status polling.
  const activityRun = await instance({ scenario: 'permission' }, { mode: 'rpc' });
  assert.deepEqual(activity(activityRun), [{ version: 1, sessionId: activityRun.state.id, review: null }], 'empty restore clears presentation');
  activityRun.state.busy = true;
  let activityModal;
  activityRun.ctx.ui.select = (_title, labels, options) => new Promise(resolve => {
    activityModal = { labels, options, resolve };
    options.signal.addEventListener('abort', () => resolve(undefined), { once: true });
  });
  const activityId = (await activityRun.spawn({ name: 'fixture\u0085review', target: '  multiline\n target\u0085revision  ', context: { mode: 'live', projectId: activityRun.projectId } })).details.reviewerId;
  await until(() => activityModal);
  const atModal = activityRun.state.statuses.at(-1);
  assert.equal(latestActivity(activityRun).waiting, true);
  const journalAtModal = atModal.entries, afterModal = activityRun.state.statuses.length;
  activityModal.resolve(activityModal.labels[0]);
  await until(() => activityRun.state.statuses.slice(afterModal).some(s => JSON.parse(s.text).review?.waiting === false));
  const settledWait = activityRun.state.statuses.slice(afterModal).find(s => s.entries === journalAtModal && JSON.parse(s.text).review?.waiting === false);
  assert(settledWait, 'dialog settle republishes without another metadata entry');
  await activityRun.terminal();
  await until(() => latestActivity(activityRun)?.outcome === 'completed');
  const projected = latestActivity(activityRun), activitySnap = await activityRun.status(activityId);
  assert.deepEqual(projected, {
    reviewerId: activityId, runId: activitySnap.latest.id, name: 'fixture review', model: 'gemini-4-neon-high',
    state: 'idle', live: true, waiting: false, startedAt: activitySnap.latest.startedAt, finishedAt: activitySnap.latest.finishedAt,
    outcome: 'completed', target: 'multiline target revision', report: activitySnap.latest.resultPath, delivery: 'queued',
  });
  assert(projected.finishedAt >= projected.startedAt);
  const sequence = activity(activityRun).flatMap(e => e.review ? [e.review] : []);
  assert.deepEqual([...new Set(sequence.map(r => r.state))], ['starting', 'preparing_tools', 'reviewing', 'idle']);
  assert(sequence.some(r => r.state === 'idle' && r.outcome === 'running' && r.finishedAt === null && r.report === null && r.delivery === 'pending'), 'finishing cannot claim a saved report or settled delivery');
  const waitingPublication = activityRun.state.statuses.findIndex(s => JSON.parse(s.text).review?.waiting);
  assert.equal(activityRun.state.statuses[waitingPublication - 1].entries, activityRun.state.statuses[waitingPublication].entries, 'dialog push does not append metadata');
  await activityRun.drain();
  assert.equal(latestActivity(activityRun).delivery, 'observed');
  assert.doesNotMatch(JSON.stringify(activityRun.state.statuses), /ASSIGNMENT_SECRET|AUTHORITY_SECRET|PERMISSION_PAYLOAD_SECRET|FINDING_BODY_SECRET|instructionPath|projectId|diagnostics|cwd/);
  assert.doesNotMatch(metadata(activityRun), /multiline|fixture review/, 'display target/name are not persisted in place of owner metadata');
  for (const status of activityRun.state.statuses) {
    assert.equal(Buffer.byteLength(status.text, 'utf8') <= 8192, true);
    assert.equal(JSON.parse(status.text).sessionId, activityRun.state.id);
  }
  assert.equal(activityRun.state.widgets.has('agy-review'), false, 'RPC never calls setWidget');
  await close(activityRun, activityId);
  assert.equal(latestActivity(activityRun).live, false); assert.equal(latestActivity(activityRun).state, 'closed');
  const clearAt = activityRun.state.statuses.length;
  const activityShutdown = activityRun.emit({ type: 'session_shutdown', reason: 'reload' });
  assert.equal(activityRun.state.statuses.length, clearAt + 1, 'old-session clear is synchronous before cleanup awaits');
  assert.equal(latestActivity(activityRun), null); await activityShutdown;

  // Same real flow, no RPC projection without every capability gate.
  for (const gate of ['tui', 'env-off', 'subagent']) {
    if (gate === 'env-off') delete process.env.HERDR_CHAT_AGY_REVIEW_UI_V1;
    if (gate === 'subagent') process.env.PI_SUBAGENT = '1';
    const item = await instance({ scenario: 'permission' }, { mode: gate === 'tui' ? 'tui' : 'rpc' });
    const id = (await item.spawn()).details.reviewerId; await item.terminal();
    if (gate === 'tui') assert.deepEqual(item.state.widgets.get('agy-review'), ['AGY review · fixture-review · idle · gemini-4-neon-high · completed']);
    await close(item, id); await item.emit({ type: 'session_shutdown', reason: 'reload' });
    assert.deepEqual(activity(item), [], gate);
    process.env.HERDR_CHAT_AGY_REVIEW_UI_V1 = '1'; delete process.env.PI_SUBAGENT;
  }

  // Both-mode: real bootstrap evidence, opaque attach, exact Neon split config,
  // output-only answer, private artifacts, busy follow-up queue/consumer.
  const both = await instance({ fragment: true, nestedStatus: true, large: true }); both.state.busy = true;
  const accepted = (await both.spawn({ context: { mode: 'both', projectId: both.projectId, sources: ['project doc pin184 read-target'] } })).details;
  assert.equal(accepted.accepted, true); assert.equal(accepted.state, 'starting');
  assert.equal((await both.logs()).length, 0, 'accepted receipt precedes subprocess startup');
  const report = await both.terminal();
  const snap = await both.status(accepted.reviewerId);
  assert.equal(snap.state, 'idle'); assert.equal(snap.latest.outcome, 'completed'); assert.equal(snap.latest.delivery, 'queued');
  assert.equal(snap.model, 'gemini-4-neon-high');
  assert.deepEqual(report.options, { deliverAs: 'followUp', triggerTurn: true });
  assert.match(report.message.content, /truncated/); assert(report.message.content.length < 10000);
  const full = await reportFile(both, report);
  assert.match(full, /X{12000}/); assert.match(full, /Outcome: completed/); assert.match(full, /Target: TARGET_SECRET revision1/);
  assert.doesNotMatch(full.split('## Review answer')[1], /INITIALIZATION_ONLY_TEXT|BOOTSTRAP_ONLY_TEXT|PRIVATE_THOUGHT/);
  const launch = (await both.logs()).find(r => r.stage === 'launch');
  assert.deepEqual(launch.args, ['acp', '--dangerously-skip-permissions'], 'new reviewers use AGY native permission bypass by default');
  assert.equal(launch.inheritedContextIdentity, false); assert.equal(launch.inheritedPiIdentity, false);
  assert.equal(process.env.CONTEXT_SESSION_ID, 'SYNTHETIC-PARENT-CONTEXT-BINDING', 'child environment filtering does not mutate the parent');
  const wire = frames(await both.logs());
  assert.deepEqual(wire.find(f => f.method === 'initialize').params, { protocolVersion: 1, clientInfo: { name: 'pi-agy-review', version: '1.0.0' }, clientCapabilities: {} });
  assert.deepEqual(wire.find(f => f.method === 'session/new').params, { cwd: both.cwd, mcpServers: [] });
  assert.deepEqual(wire.filter(f => f.method === 'session/set_config_option').map(f => [f.params.configId, f.params.value]), [['model', 'gemini-4-neon'], ['thought_level', 'high']]);
  assert.equal(wire.filter(f => f.method === 'session/prompt').length, 3);
  const startupLogs = await both.logs();
  assert.deepEqual(startupLogs.filter(r => ['initialization', 'bootstrap', 'review'].includes(r.stage)).map(r => r.stage), ['initialization', 'bootstrap', 'review']);
  const initializationIndex = startupLogs.findIndex(r => r.stage === 'initialization');
  const setupIndex = startupLogs.findIndex(r => r.stage === 'bootstrap');
  const primer = startupLogs.slice(initializationIndex, setupIndex);
  assert.doesNotMatch(primer[0].text, new RegExp(`${both.projectId}|TARGET_SECRET|ASSIGNMENT_SECRET|AUTHORITY_SECRET|pin184`));
  assert.equal(primer.some(r => r.frame?.params?.update?.rawInput?.ToolName?.startsWith('context_')), false, 'no Context calls during initialization');
  assert(primer.some(r => r.direction === 'out' && r.frame.result?.stopReason === 'end_turn'), 'initialization settles before Context setup');
  const reviewIndex = startupLogs.findIndex(r => r.stage === 'review');
  assert(startupLogs.slice(setupIndex, reviewIndex).some(r => {
    const update = r.frame?.params?.update;
    return update?.sessionUpdate === 'tool_call_update' && update.status === 'completed' && update.content?.some(c => c.content?.text === JSON.stringify({ selected: { id: both.projectId } }));
  }), 'completed native expected-owner status precedes substantive instruction read');
  const bootstrap = startupLogs.find(r => r.stage === 'bootstrap').text;
  assert.doesNotMatch(bootstrap, /TARGET_SECRET|ASSIGNMENT_SECRET|AUTHORITY_SECRET|pin184/);
  for (const path of [snap.directory, dirname(snap.directory), dirname(dirname(snap.directory))]) assert.equal((await stat(path)).mode & 0o777, 0o700);
  for (const path of [snap.latest.instructionPath, snap.latest.resultPath]) assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.match(await readFile(snap.latest.instructionPath, 'utf8'), /ASSIGNMENT_SECRET/);
  assert.doesNotMatch(metadata(both), /TARGET_SECRET|ASSIGNMENT_SECRET|AUTHORITY_SECRET|X{100}|PERMISSION_PAYLOAD_SECRET|INITIALIZATION_ONLY_TEXT|BOOTSTRAP_ONLY_TEXT/);
  await both.drain(); assert.equal((await both.status(accepted.reviewerId)).latest.delivery, 'observed');
  await assert.rejects(both.spawn(), /including idle/);
  for (const extra of [{ model: 'gemini-4-carbon-medium' }, { context: { mode: 'none' } }, { cwd: both.cwd }, { name: 'renamed' }]) await assert.rejects(both.call({ action: 'send', id: accepted.reviewerId, target: 'new', assignment: 'new', permissions: 'new', ...extra }));
  const next = (await both.call({ action: 'send', id: accepted.reviewerId, target: 'TARGET2 revision2', assignment: 'SECOND_ASSIGNMENT', permissions: 'SECOND_AUTHORITY read only' })).details;
  assert.notEqual(next.runId, accepted.runId); await both.terminal(2);
  const nextFull = await reportFile(both, both.state.reports[1]);
  assert.match(nextFull, /Target: TARGET2 revision2/); assert.match(nextFull, /Review 2/); assert.doesNotMatch(nextFull, /Review 1|INITIALIZATION_ONLY_TEXT|BOOTSTRAP_ONLY_TEXT/);
  const reads = (await both.logs()).filter(r => r.stage === 'review');
  assert.match(reads[1].instruction, /SECOND_AUTHORITY/); assert.doesNotMatch(reads[1].instruction, /AUTHORITY_SECRET|TARGET_SECRET/);
  assert.equal((await both.logs()).filter(r => r.stage === 'launch').length, 1);
  assert.equal((await both.logs()).filter(r => r.stage === 'initialization').length, 1, 'send reuses readiness without another primer');
  assert.equal((await both.logs()).filter(r => r.stage === 'bootstrap').length, 1, 'send does not repeat Context setup');
  await close(both, accepted.reviewerId);
  await assert.rejects(both.call({ action: 'send', id: accepted.reviewerId, target: 'x', assignment: 'x', permissions: 'x' }), /live idle/);

  // Grounding modes/recovery classifications at the actual registered caller.
  for (const mode of ['none', 'pinned']) {
    const item = await instance(); const r = (await item.spawn({ context: { mode, ...(mode === 'pinned' ? { sources: ['accessible file/pin'] } : {}) }, target: 'multiline\nreview target', permissions: 'read only\nno writes' })).details;
    const rep = await item.terminal(); assert.match(rep.message.content, /no live attachment requested or verified; native MCP readiness not checked/);
    assert.equal((await item.logs()).filter(r => ['initialization', 'bootstrap'].includes(r.stage)).length, 0);
    assert.equal(frames(await item.logs()).filter(f => f.method === 'session/prompt').length, 1); await close(item, r.reviewerId);
  }
  // Regression: one physical session/new + housekeeping write must not race the
  // await continuation installing sessionId, nor redundantly set matching config.
  const coalesced = await instance({ scenario: 'coalesced-startup' });
  const coalescedId = (await coalesced.spawn()).details.reviewerId;
  await coalesced.terminal();
  assert.equal((await coalesced.status(coalescedId)).latest.outcome, 'completed');
  const coalescedLogs = await coalesced.logs();
  assert(coalescedLogs.some(row => row.stage === 'coalesced-session-new'));
  assert.equal(frames(coalescedLogs).filter(frame => frame.method === 'session/set_config_option').length, 0, 'advertised Neon High already matches both split values');
  assert.equal(coalescedLogs.filter(row => row.stage === 'review').length, 1);
  await close(coalesced, coalescedId);

  // Regression: native status, not negative-echo prose, decides readiness.
  const negativeProse = await instance({ scenario: 'confirmed-negative-prose' });
  const negativeId = (await negativeProse.spawn({ context: { mode: 'live', projectId: negativeProse.projectId } })).details.reviewerId;
  const negativeReport = await negativeProse.terminal();
  assert.equal((await negativeProse.status(negativeId)).latest.outcome, 'completed');
  assert.match(await reportFile(negativeProse, negativeReport), /No authentication required\. No auth, denial or schema errors; not a wrong project\./);
  assert.equal((await negativeProse.logs()).filter(row => row.stage === 'bootstrap').length, 1);
  assert.equal((await negativeProse.logs()).filter(row => row.stage === 'review').length, 1);
  await close(negativeProse, negativeId);

  for (const scenario of ['late', 'uncertain']) {
    const item = await instance({ scenario }); const r = (await item.spawn({ context: { mode: 'live', projectId: item.projectId, sources: ['optional read-target'] } })).details;
    await item.terminal(); assert.equal((await item.status(r.reviewerId)).latest.outcome, 'completed');
    const logs = await item.logs(); assert.equal(logs.filter(r => r.stage === 'bootstrap').length, 2); assert.equal(logs.filter(r => r.stage === 'review').length, 1);
    assert.equal(logs.filter(r => r.stage === 'initialization').length, 1);
    assert.equal(frames(logs).filter(f => f.method === 'session/prompt').length, 4, 'primer + setup + one recovery + review, no extra warmup');
    if (scenario === 'uncertain') assert.match(logs.filter(r => r.stage === 'bootstrap')[1].text, /READ-ONLY RECOVERY/);
    const secondPrompt = logs.findIndex(r => r.stage === 'bootstrap' && r.number === 2);
    assert(logs.slice(0, secondPrompt).some(r => r.direction === 'out' && r.frame.result?.stopReason === 'end_turn'), 'first bootstrap settles before recovery');
    await close(item, r.reviewerId);
  }
  for (const [scenario, expected, attempts] of [
    ['absent', /readiness unavailable|dispatcher not published/i, 2], ['uncertain-failed', /readiness unavailable/i, 2], ['uncertain-repeated', /attempted another attach/, 2],
    ['wrong', /different project/, 1], ['opaque-status', /unavailable\/opaque/, 1], ['identity', /omit _session_id/, 1],
    ['denied', /prerequisite failure|Context call failed/, 1], ['disabled', /prerequisite failure/, 1],
    ['dependency', /prerequisite failure/, 1], ['invalid-pin', /prerequisite failure/, 1], ['schema', /prerequisite failure/, 1],
  ]) {
    const item = await instance({ scenario });
    if (scenario === 'denied') item.ctx.ui.select = async (_t, labels) => labels[2];
    const r = (await item.spawn({ context: { mode: 'live', projectId: item.projectId } })).details;
    const rep = await item.terminal(); const status = await item.status(r.reviewerId);
    assert.equal(status.latest.outcome, 'failed', scenario); assert.match(rep.message.content, expected, scenario);
    const logs = await item.logs(); assert.equal(logs.filter(r => r.stage === 'bootstrap').length, attempts, scenario); assert.equal(logs.filter(r => r.stage === 'review').length, 0, scenario);
    assert.equal(logs.filter(r => r.stage === 'initialization').length, 1, scenario);
    assert.equal(frames(logs).filter(f => f.method === 'session/prompt').length, attempts + 1, scenario);
    assert.equal((await stat(status.latest.resultPath)).mode & 0o777, 0o600); await gone(item);
  }
  for (const stage of ['initialization', 'bootstrap']) for (const stopReason of ['cancelled', 'refusal', 'max_tokens', 'max_turn_requests']) {
    const item = await instance({ [`${stage}Stop`]: stopReason, scenario: 'absent' }); const r = (await item.spawn({ context: { mode: 'live', projectId: item.projectId } })).details;
    const rep = await item.terminal(); assert.match(rep.message.content, new RegExp(`${stage} stopped with ${stopReason}`));
    const logs = await item.logs();
    assert.equal(logs.filter(r => r.stage === 'initialization').length, 1);
    assert.equal(logs.filter(r => r.stage === 'bootstrap').length, stage === 'bootstrap' ? 1 : 0);
    assert.equal(logs.filter(r => r.stage === 'review').length, 0); await gone(item);
  }
  for (const scenario of ['initialization-failed', 'initialization-context']) {
    const item = await instance({ scenario }); const r = (await item.spawn({ context: { mode: 'live', projectId: item.projectId } })).details;
    const rep = await item.terminal(); assert.equal((await item.status(r.reviewerId)).latest.outcome, 'failed');
    assert.match(rep.message.content, scenario === 'initialization-failed' ? /initialization tool failed/ : /initialization attempted a Context operation/);
    const logs = await item.logs();
    assert.equal(frames(logs).filter(f => f.method === 'session/prompt').length, 1, 'native primer failure/unauthorized Context operation blocks setup even with end_turn');
    assert.equal(logs.filter(r => ['bootstrap', 'review'].includes(r.stage)).length, 0); await gone(item);
  }

  // Every accepted startup failure saves diagnostics and queues a terminal report.
  for (const scenario of ['auth', 'version', 'missing-model', 'model-refused']) {
    const item = await instance({ scenario }); const r = (await item.spawn()).details; assert.equal(r.accepted, true);
    const rep = await item.terminal(); const snap = await item.status(r.reviewerId);
    assert.equal(snap.latest.outcome, 'failed'); assert.equal(snap.state, 'failed'); assert.match(await reportFile(item, rep), /## Bootstrap \/ diagnostic evidence/);
    assert.equal(frames(await item.logs()).filter(f => f.method === 'session/prompt').length, 0); await gone(item);
  }
  const override = await instance(); const overrideId = (await override.spawn({ model: 'gemini-4-carbon-medium' })).details.reviewerId;
  await override.terminal(); assert.equal((await override.status(overrideId)).latest.outcome, 'completed');
  assert.deepEqual(frames(await override.logs()).filter(f => f.method === 'session/set_config_option'), [], 'an explicitly requested family/thinking pair already matches'); await close(override, overrideId);
  const unsupported = (await override.spawn({ model: 'gemini-pro-orchestrator' })).details.reviewerId;
  const unsupportedReport = await override.terminal(2);
  assert.equal((await override.status(unsupported)).latest.outcome, 'failed');
  assert.match(unsupportedReport.message.content, /family-plus-thinking ID uniquely mappable to split configuration; family-only\/orchestrator IDs are unsupported/);
  assert.equal((await override.logs()).filter(row => row.stage === 'review').length, 1, 'unsupported advertised family-only ID never dispatches a review');
  await gone(override);

  // Parent-turn abort is not lifetime cancellation; explicit stop is.
  const running = await instance({ scenario: 'review-hold' }); const controller = new AbortController();
  const held = (await running.spawn({}, controller.signal)).details;
  await until(async () => (await running.logs()).some(r => r.stage === 'held'));
  controller.abort(); await running.emit({ type: 'agent_settled', aborted: true });
  assert.equal((await running.status(held.reviewerId)).state, 'reviewing');
  await assert.rejects(running.call({ action: 'send', id: held.reviewerId, target: 'new', assignment: 'new', permissions: 'new' }), /live idle/);
  await release(running); await running.terminal(); assert.equal((await running.status(held.reviewerId)).latest.outcome, 'completed'); await close(running, held.reviewerId);
  for (const scenario of ['control-hold', 'initialization-hold', 'bootstrap-hold', 'review-hold']) {
    const live = ['initialization-hold', 'bootstrap-hold'].includes(scenario);
    const item = await instance({ scenario }); const r = (await item.spawn({ context: { mode: live ? 'live' : 'none', ...(live ? { projectId: item.projectId } : {}) } })).details;
    await until(async () => (await item.logs()).some(row => scenario === 'control-hold' ? row.direction === 'in' && row.frame.method === 'initialize' : row.stage === (scenario === 'initialization-hold' ? 'initialization' : scenario === 'bootstrap-hold' ? 'bootstrap' : 'held')));
    const stopping = item.call({ action: 'stop', id: r.reviewerId });
    await assert.rejects(item.call({ action: 'send', id: r.reviewerId, target: 'new', assignment: 'x', permissions: 'x' }), /live idle/);
    await stopping; await item.terminal(); await gone(item);
    assert.equal((await item.status(r.reviewerId)).latest.outcome, 'cancelled');
    assert.equal((await item.logs()).filter(row => row.stage === 'cancel').length, scenario === 'control-hold' ? 0 : 1);
    if (live) {
      assert.equal((await item.logs()).filter(row => row.stage === 'review').length, 0);
      if (scenario === 'initialization-hold') assert.equal((await item.logs()).filter(row => row.stage === 'bootstrap').length, 0);
      const partial = await reportFile(item, item.state.reports[0]);
      assert.match(partial, scenario === 'initialization-hold' ? /INITIALIZATION_ONLY_TEXT/ : /BOOTSTRAP_ONLY_TEXT/);
      assert.doesNotMatch(partial.split('## Review answer')[1], /INITIALIZATION_ONLY_TEXT|BOOTSTRAP_ONLY_TEXT/);
    }
  }
  const escalation = await instance({ scenario: 'shutdown-escalation' });
  const escalationId = (await escalation.spawn()).details.reviewerId;
  await until(async () => (await escalation.logs()).some(r => r.stage === 'held'));
  const stopStarted = Date.now(); await close(escalation, escalationId);
  assert(Date.now() - stopStarted >= 4500 && Date.now() - stopStarted < 9000, 'cancel wait, EOF, SIGTERM and SIGKILL are separately bounded');
  assert((await escalation.logs()).some(r => r.stage === 'term'));
  assert((await escalation.logs()).some(r => r.stage === 'eof'));
  assert.equal((await escalation.status(escalationId)).latest.outcome, 'cancelled');
  const navigation = await instance({ scenario: 'review-hold' }); const nav = (await navigation.spawn()).details;
  await until(async () => (await navigation.logs()).some(row => row.stage === 'held'));
  navigation.state.branch = []; await navigation.emit({ type: 'session_tree', newLeafId: null });
  assert.deepEqual(await navigation.status(), []); assert.equal(navigation.state.reports.length, 0); await gone(navigation);
  const shutdown = await instance({ scenario: 'review-hold' }, { mode: 'rpc' }); const sh = (await shutdown.spawn()).details;
  await until(async () => (await shutdown.logs()).some(row => row.stage === 'held'));
  await shutdown.emit({ type: 'session_shutdown', reason: 'reload' }); await gone(shutdown);
  const restored = await instance({}, { mode: 'rpc', id: shutdown.state.id, branch: shutdown.state.branch });
  assert.equal(latestActivity(restored).live, false); assert.equal(latestActivity(restored).state, 'closed');
  assert.equal(latestActivity(restored).outcome, 'interrupted'); assert.equal(latestActivity(restored).target, null);
  // Legacy branch snapshots without additive timing remain readable, with unknown duration.
  const legacyBranch = structuredClone(shutdown.state.branch);
  for (const entry of legacyBranch) if (entry.data?.latest) delete entry.data.latest.finishedAt;
  const legacy = await instance({}, { mode: 'rpc', id: shutdown.state.id, branch: legacyBranch });
  assert.equal(latestActivity(legacy).finishedAt, null); assert.equal(latestActivity(legacy).live, false);
  assert.equal((await restored.status(sh.reviewerId)).state, 'closed'); assert.equal((await restored.status(sh.reviewerId)).latest.outcome, 'interrupted');
  assert.equal(restored.state.reports.length, 0); assert.equal((await restored.logs()).length, 0);
  const different = await instance({}, { branch: shutdown.state.branch }); assert.deepEqual(await different.status(), []);
  const preflight = await instance(); const starting = preflight.spawn();
  await preflight.emit({ type: 'session_tree', newLeafId: null }); await assert.rejects(starting, /stopped or owner departed/); assert.equal((await preflight.logs()).length, 0);

  // Human permission fidelity, including duplicate labels/persistent choices,
  // finite arrival deadline, FIFO queue wait and stop cancellation.
  const permissions = await instance({ scenario: 'permission-two' }, { mode: 'rpc' });
  const modals = [];
  permissions.ctx.ui.select = (title, labels, options) => new Promise(resolve => { const modal = { title, labels, options, resolve }; modals.push(modal); options.signal.addEventListener('abort', () => resolve(undefined), { once: true }); });
  const permissionId = (await permissions.spawn()).details.reviewerId;
  await until(() => modals.length === 1);
  assert.equal(modals[0].options.blockedKind, 'permission'); assert.match(modals[0].labels[1], /^2\. Allow.*PERSISTENT/);
  assert.equal(modals[0].options.timeout <= 300000 && modals[0].options.timeout > 295000, true);
  modals[0].resolve(modals[0].labels[1]); await until(() => modals.length === 2);
  modals[1].resolve(modals[1].labels[2]); await permissions.terminal();
  const answers = (await permissions.logs()).find(r => r.stage === 'permissions-finished').responses;
  assert.deepEqual(answers, [{ outcome: 'selected', optionId: 'persistent-B' }, { outcome: 'selected', optionId: 'deny-C' }]);
  assert.doesNotMatch(metadata(permissions), /PERMISSION_PAYLOAD_SECRET|persistent-B/); await close(permissions, permissionId);
  for (const how of ['dismiss', 'no-ui', 'stop', 'navigate']) {
    const item = await instance({ scenario: 'permission' }, { mode: how === 'dismiss' ? 'rpc' : 'tui' }); let modal;
    item.ctx.ui.select = (_t, _l, options) => new Promise(resolve => { modal = { options, resolve }; options.signal.addEventListener('abort', () => resolve(undefined), { once: true }); });
    const id = (await item.spawn()).details.reviewerId;
    if (how === 'no-ui') item.ctx.hasUI = false;
    else { await until(() => modal); if (how === 'dismiss') modal.resolve(undefined); if (how === 'stop') await item.call({ action: 'stop', id }); if (how === 'navigate') { item.state.branch = []; await item.emit({ type: 'session_tree', newLeafId: null }); } }
    if (how === 'navigate') { assert.equal(item.state.reports.length, 0); await gone(item); continue; }
    await item.terminal();
    const replies = frames(await item.logs()).filter(f => typeof f.id === 'string' && f.id.startsWith('permission-'));
    assert.deepEqual(replies.map(f => f.result.outcome), [{ outcome: 'cancelled' }], how);
    if (how !== 'stop') await close(item, id);
  }

  // Controlled wall-clock advancement exercises the actual timer owners, not
  // readiness/dialog stubs or a production timeout flag. External peer is real.
  const nativeSetTimeout = global.setTimeout, nativeClearTimeout = global.clearTimeout, nativeNow = Date.now;
  const timerRecords = []; let clockOffset = 0;
  global.setTimeout = (callback, ms, ...args) => {
    const handle = nativeSetTimeout(callback, ms, ...args);
    if (ms > 100000) timerRecords.push({ handle, ms, callback: () => callback(...args), cleared: false });
    return handle;
  };
  global.clearTimeout = handle => { const timer = timerRecords.find(t => t.handle === handle); if (timer) timer.cleared = true; return nativeClearTimeout(handle); };
  Date.now = () => nativeNow() + clockOffset;
  try {
    const paused = await instance({ scenario: 'permission-bootstrap' }); let permissionModal;
    paused.ctx.ui.select = (_title, labels, options) => new Promise(resolve => { permissionModal = { labels, options, resolve }; options.signal.addEventListener('abort', () => resolve(undefined), { once: true }); });
    const startTimers = timerRecords.length;
    const pausedId = (await paused.spawn({ context: { mode: 'live', projectId: paused.projectId } })).details.reviewerId;
    await until(() => permissionModal);
    const pausedBudget = timerRecords.slice(startTimers).find(t => t.ms <= 120000 && t.ms > 119000);
    assert(pausedBudget?.cleared, 'active bootstrap timer is stopped while human permission waits');
    clockOffset += 150000; // More than the active bootstrap budget, but within human deadline.
    permissionModal.resolve(permissionModal.labels[0]); await paused.terminal();
    assert.equal((await paused.status(pausedId)).latest.outcome, 'completed', 'human wait does not consume active bootstrap budget');
    assert(timerRecords.slice(startTimers).filter(t => t.ms <= 120000 && t.ms > 119000).length >= 2, 'remaining active budget resumes after human wait');
    await close(paused, pausedId);

    const expired = await instance({ scenario: 'permission-two' }); const shown = [];
    expired.ctx.ui.select = (title, labels, options) => new Promise(resolve => { shown.push({ title, labels, options }); options.signal.addEventListener('abort', () => resolve(undefined), { once: true }); });
    const arrivalTimers = timerRecords.length;
    const expiredId = (await expired.spawn()).details.reviewerId;
    await until(() => timerRecords.slice(arrivalTimers).filter(t => t.ms === 300000).length === 2 && shown.length === 1);
    clockOffset += 300001;
    timerRecords.slice(arrivalTimers).find(t => t.ms === 300000).callback();
    await expired.terminal();
    assert.equal(shown.length, 1, 'expired queued permission never opens another dialog');
    assert.deepEqual((await expired.logs()).find(r => r.stage === 'permissions-finished').responses, [{ outcome: 'cancelled' }, { outcome: 'cancelled' }]);
    await close(expired, expiredId);

    for (const stage of ['initialization', 'bootstrap']) {
      const budgetEnded = await instance({ scenario: `${stage}-hold` });
      const budgetStart = timerRecords.length;
      const budgetId = (await budgetEnded.spawn({ context: { mode: 'live', projectId: budgetEnded.projectId } })).details.reviewerId;
      await until(async () => (await budgetEnded.logs()).some(r => r.stage === stage));
      timerRecords.slice(budgetStart).find(t => t.ms <= 120000 && t.ms > 119000 && !t.cleared).callback();
      const budgetReport = await budgetEnded.terminal(); assert.match(budgetReport.message.content, /active budget exhausted/);
      assert.equal((await budgetEnded.status(budgetId)).latest.outcome, 'failed');
      assert.equal((await budgetEnded.logs()).filter(r => r.stage === 'review').length, 0);
      if (stage === 'initialization') assert.equal((await budgetEnded.logs()).filter(r => r.stage === 'bootstrap').length, 0, 'initialization consumes the shared active budget and cannot advance after expiry');
      await gone(budgetEnded);
    }
  } finally { Date.now = nativeNow; global.setTimeout = nativeSetTimeout; global.clearTimeout = nativeClearTimeout; }

  // Control/turn timers are distinct. A real >30s substantive turn completes.
  const long = await instance({ delayReview: 31000 });
  const longId = (await long.spawn()).details.reviewerId; await long.terminal(1, 36000);
  assert.equal((await long.status(longId)).latest.outcome, 'completed'); await close(long, longId);
  const timeout = await instance({ scenario: 'control-hold' }); const timeoutId = (await timeout.spawn()).details.reviewerId;
  const timed = await timeout.terminal(1, 35000); assert.match(timed.message.content, /control timed out after 30 seconds/); await gone(timeout);

  // Malformed, oversized, partial/clean EOF, reverse request and completion reasons.
  for (const scenario of ['malformed', 'oversized', 'partial-eof', 'eof', 'reverse', 'unrelated-response', 'mismatched-session', 'review-identity']) {
    const item = await instance({ scenario }); const id = (await item.spawn()).details.reviewerId; await item.terminal();
    assert.equal((await item.status(id)).latest.outcome, ['reverse', 'unrelated-response'].includes(scenario) ? 'completed' : 'failed', scenario);
    if (scenario === 'reverse') { await until(async () => frames(await item.logs()).some(f => f.id === 'unsupported')); assert.equal(frames(await item.logs()).find(f => f.id === 'unsupported').error.code, -32601); }
    if (['reverse', 'unrelated-response'].includes(scenario)) await close(item, id);
    else await gone(item);
  }
  for (const stopReason of ['cancelled', 'refusal', 'max_tokens', 'max_turn_requests']) {
    const item = await instance({ stopReason }); const id = (await item.spawn()).details.reviewerId; const rep = await item.terminal();
    assert.equal((await item.status(id)).latest.outcome, stopReason === 'cancelled' ? 'cancelled' : 'incomplete'); assert.match(await reportFile(item, rep), new RegExp(`Stop reason: ${stopReason}`)); await close(item, id);
  }

  // Notification failure retains execution evidence without replay. Observation
  // cannot rewrite a newer run or a replacement owner's state.
  const failedNotify = await instance({}, { mode: 'rpc' });
  const recordStatus = failedNotify.ctx.ui.setStatus;
  failedNotify.ctx.ui.setStatus = (...args) => { recordStatus(...args); throw new Error('Synthetic presentation failure'); };
  failedNotify.runtime.sendMessage = () => { throw new Error('Synthetic notification failure'); };
  const notifyId = (await failedNotify.spawn()).details.reviewerId;
  await until(async () => (await failedNotify.status(notifyId)).latest.error?.includes('notification failed'));
  const notify = await failedNotify.status(notifyId); assert.equal(notify.latest.outcome, 'completed'); assert.match(await readFile(notify.latest.resultPath, 'utf8'), /Review 1/);
  await until(() => latestActivity(failedNotify)?.outcome === 'completed');
  assert.equal(latestActivity(failedNotify).report, notify.latest.resultPath); assert.equal(latestActivity(failedNotify).delivery, 'retained');
  assert.match((await failedNotify.status(notifyId)).latest.error, /^Report notification failed;/, 'UI failures cannot masquerade as metadata errors');
  assert.equal((await failedNotify.logs()).filter(r => r.stage === 'review').length, 1); await close(failedNotify, notifyId);
  const saveFail = await instance({ scenario: 'review-hold' }, { mode: 'rpc' }); const saveId = (await saveFail.spawn()).details.reviewerId;
  await until(async () => (await saveFail.logs()).some(r => r.stage === 'held'));
  const saveSnap = await saveFail.status(saveId); await rm(saveSnap.directory, { recursive: true }); await writeFile(saveSnap.directory, 'not a directory');
  await release(saveFail); const failedSaveReport = await saveFail.terminal(); assert.match(failedSaveReport.message.content, /could not be saved/); assert.equal((await saveFail.status(saveId)).latest.outcome, 'completed');
  await until(() => latestActivity(saveFail)?.outcome === 'completed'); assert.equal(latestActivity(saveFail).report, null);
  await close(saveFail, saveId);
  const queued = await instance(); queued.state.busy = true; const qid = (await queued.spawn()).details.reviewerId;
  const old = await queued.terminal();
  await queued.call({ action: 'send', id: qid, target: 'new', assignment: 'new', permissions: 'new' }); await queued.terminal(2);
  await queued.record(old.message); assert.equal((await queued.status(qid)).latest.delivery, 'queued', 'old report observation cannot mark newer run observed');
  const oldMessage = queued.state.reports[1].message; queued.state.branch = []; await queued.emit({ type: 'session_tree' });
  await queued.record(oldMessage); assert.deepEqual(await queued.status(), []); await gone(queued);
  for (const item of instances) assert.equal(item.state.widgets.get('subagent'), 'native-untouched');

  // Real SDK caller and native metadata/followUp consumer. Only the external
  // AGY process, model stream and terminal presentation are synthetic here.
  const nativeCwd = join(scratch, 'native-caller'); await mkdir(nativeCwd);
  await writeFile(join(nativeCwd, 'fixture.json'), JSON.stringify({ projectId: randomUUID(), scenario: 'permission' })); await writeFile(join(nativeCwd, 'wire.jsonl'), '');
  const provider = join(scratch, 'synthetic-parent.ts');
  await writeFile(provider, `import {AssistantMessageEventStream} from '@earendil-works/pi-ai';
export default pi=>{let calls=0;pi.registerProvider('agy-fixture',{api:'synthetic-agy-parent',apiKey:'synthetic',baseUrl:'http://unused.invalid',models:[{id:'parent',name:'Synthetic parent',reasoning:false,input:['text'],cost:{input:0,output:0,cacheRead:0,cacheWrite:0},contextWindow:100000,maxTokens:4096}],
streamSimple(model,context,options){const stream=new AssistantMessageEventStream();void(async()=>{calls++;if(calls===1)await new Promise(resolve=>{globalThis.agyFixtureRelease=resolve;});const message={role:'assistant',api:model.api,provider:model.provider,model:model.id,content:[{type:'text',text:'Synthetic parent turn '+calls}],stopReason:'stop',timestamp:Date.now(),usage:{input:1,output:1,cacheRead:0,cacheWrite:0,totalTokens:2,cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0}}};stream.push({type:'start',partial:{...message,content:[]}});stream.push({type:'done',reason:'stop',message});stream.end();})();return stream;}});};`, { mode: 0o600 });
  const { createAgentSessionServices, createAgentSessionFromServices, ModelRuntime, SessionManager, SettingsManager } = await import(pathToFileURL(join(root, 'dist/index.js')));
  const modelRuntime = await ModelRuntime.create({ authPath: join(scratch, 'native-auth.json'), modelsPath: null, modelsStorePath: join(scratch, 'native-models.json'), allowModelNetwork: false });
  const services = await createAgentSessionServices({ cwd: nativeCwd, agentDir: process.env.PI_CODING_AGENT_DIR, modelRuntime, settingsManager: SettingsManager.inMemory({ cacheWarming: 'off', compaction: { enabled: false }, retry: { enabled: false } }), resourceLoaderOptions: { additionalExtensionPaths: [join(directory, '../index.ts'), provider] } });
  assert.deepEqual(services.resourceLoader.getExtensions().errors, []);
  const { session } = await createAgentSessionFromServices({ services, sessionManager: SessionManager.inMemory(nativeCwd), model: modelRuntime.getModel('agy-fixture', 'parent') });
  try {
    const nativeDialogs = [];
    await session.bindExtensions({ mode: 'rpc', uiContext: {
      notify: () => {}, setWidget: () => assert.fail('RPC caller must not require a TUI widget'),
      select: async (title, labels, options) => { nativeDialogs.push({ title, labels, options }); return labels[0]; },
    } });
    const nativeTool = session.agent.state.tools.find(tool => tool.name === 'agy_review'); assert(nativeTool, 'real SDK registry exposes the registered tool');
    const nativeCall = args => nativeTool.execute(randomUUID(), args);
    const parentTurn = session.prompt('Hold the synthetic parent stream while the external review completes.');
    await until(() => typeof globalThis.agyFixtureRelease === 'function');
    const receipt = await nativeCall({ action: 'spawn', name: 'native-fixture', cwd: nativeCwd, target: 'SDK target rev1', assignment: 'SDK_ASSIGNMENT_SECRET', permissions: 'SDK_AUTHORITY_SECRET read-only', context: { mode: 'none' } });
    const nativeId = receipt.details.reviewerId; assert.equal(receipt.details.accepted, true);
    await until(async () => (await nativeCall({ action: 'status', id: nativeId })).details.latest.delivery === 'queued', 'native busy parent report queued');
    assert.equal(session.messages.filter(m => m.role === 'custom' && m.customType === 'agy-review-report').length, 0);
    globalThis.agyFixtureRelease(); await parentTurn;
    await until(async () => (await nativeCall({ action: 'status', id: nativeId })).details.latest.delivery === 'observed', 'real SDK message_end observation');
    const nativeReport = session.messages.find(m => m.role === 'custom' && m.customType === 'agy-review-report'); assert.match(nativeReport.content, /Review 1/);
    assert.equal(nativeDialogs.length, 1, 'real RPC-mode SDK caller relays the ACP permission to its UI');
    assert.equal(nativeDialogs[0].options.blockedKind, 'permission');
    assert.match(nativeReport.content, /"optionId":"once-A"/, 'only the selected UI choice reaches AGY');
    const nativeMetadata = session.sessionManager.getBranch().filter(e => e.type === 'custom' && e.customType === 'agy-review-state');
    assert(nativeMetadata.some(e => e.data.latest.delivery === 'queued')); assert.equal(nativeMetadata.at(-1).data.latest.delivery, 'observed');
    assert.doesNotMatch(JSON.stringify(nativeMetadata), /SDK_ASSIGNMENT_SECRET|SDK_AUTHORITY_SECRET|FINDING_BODY_SECRET/);
    assert.match(await readFile(nativeReport.details.resultPath, 'utf8'), /SDK target rev1/);
    await nativeCall({ action: 'stop', id: nativeId });
    const nativeLaunches = (await readFile(join(nativeCwd, 'wire.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse).filter(r => r.stage === 'launch');
    for (const { pid } of nativeLaunches) assert.throws(() => process.kill(pid, 0), /ESRCH/);
  } finally { globalThis.agyFixtureRelease?.(); delete globalThis.agyFixtureRelease; await session.extensionRunner.emit({ type: 'session_shutdown', reason: 'quit' }); session.dispose(); }
  console.log('PASS agy-review: real offline RPC-mode SDK caller and permission dialog, native busy-parent followUp queue/message_end, metadata privacy and report readback.');
  console.log('PASS agy-review: real Pi loader/schema and external ACP fixture; modes/readiness/recovery, exact model/config, acceptance/failures, private files/metadata, serial authority/output reset, permissions/FIFO, abort/stop/owner fences, real 30s control vs long turn, framing/stop reasons and save-before-followUp observation.');
} finally {
  for (const item of instances) await item.emit({ type: 'session_shutdown', reason: 'quit' });
  for (const item of instances) await gone(item);
  for (const key of Object.keys(process.env)) if (!(key in original)) delete process.env[key];
  Object.assign(process.env, original);
  await rm(scratch, { recursive: true, force: true });
}
