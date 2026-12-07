// Run: node pi/extensions/subagent/tests/test.mjs
// Real Pi loader/SDK/CLI and child processes; deterministic RPC and synthetic
// model boundaries, scratch settings/SQLite and local fake MCP only.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { prepareContextArtifacts, contextReadInstructions } from '../context.ts';
import fs, { mkdtemp, mkdir, readFile, writeFile, rm, stat, cp, rename, symlink } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const directory = dirname(fileURLToPath(import.meta.url));
const root = process.env.PI_TEST_PACKAGE_ROOT || join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), '@earendil-works/pi-coding-agent');
const { loadExtensions, createExtensionRuntime, clearExtensionCache } = await import(pathToFileURL(join(root, 'dist/core/extensions/loader.js')));
const { createEventBus } = await import(pathToFileURL(join(root, 'dist/core/event-bus.js')));
const { visibleWidth, stripTerminalSequences, getKeybindings } = await import(pathToFileURL(join(root, 'node_modules/@earendil-works/pi-tui/dist/index.js')));
const themes = await import(pathToFileURL(join(root, 'dist/modes/interactive/theme/theme.js')));
themes.initTheme('light', false);
const scratch = await mkdtemp(join(tmpdir(), 'pi-subagent-test-'));
const originalEnv = { ...process.env };
const originalScript = process.argv[1];
const instances = [];
const readerSessions = [];
let entryId = 0;

async function until(check, message = 'condition') {
  for (let i = 0; i < 400; i++) { if (await check()) return; await delay(10); }
  throw new Error(`Timed out waiting for ${message}`);
}
async function logs() { return (await readFile(process.env.TEST_SUBAGENT_LOG, 'utf8')).split('\n').filter(Boolean).map(JSON.parse); }
async function instance({ id = `parent-${instances.length}`, branch = [], flag, mode = 'tui', entry = join(directory, '../index.ts') } = {}) {
  const runtime = createExtensionRuntime();
  const state = { id, branch: structuredClone(branch), reports: [], queue: [], busy: false, warnings: [], widgets: new Map([['task', 'untouched task'], ['todo', 'untouched todo'], ['physical-model-usage', 'untouched model usage']]), widgetUpdates: 0, renderRequests: 0, customCalls: 0 };
  runtime.appendEntry = (customType, data) => state.branch.push({ type: 'custom', id: `entry-${++entryId}`, customType, data: structuredClone(data) });
  const bus = createEventBus();
  const loaded = await loadExtensions([entry], scratch, bus, runtime);
  assert.deepEqual(loaded.errors, []);
  const extension = loaded.extensions[0];
  if (flag) runtime.flagValues.set('subagent-model', flag);
  assert.equal(runtime.pendingVirtualModelRegistrations.length, 0);
  const models = [
    { provider: 'test', id: 'chosen', cost: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 } }, { provider: 'test', id: 'explicit' }, { provider: 'test', id: 'mismatch' },
    { provider: 'test', id: 'unpriced', cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } },
    { provider: 'openai', id: 'gpt-6.1-sol' }, { provider: 'anthropic', id: 'claude-sonnet-5-5' },
    { provider: 'test', id: 'unsafe-router', api: 'pi-virtual' },
  ];
  const ctx = {
    cwd: scratch, mode, hasUI: true, model: models[0], thinkingLevel: 'high',
    isIdle: () => !state.busy,
    sessionManager: { getSessionId: () => state.id, getBranch: () => state.branch },
    modelRegistry: { find: (provider, id) => models.find((model) => model.provider === provider && model.id === id), getAvailable: () => models },
    isProjectTrusted: () => true, hasPendingMessages: () => state.queue.length > 0,
    ui: {
      notify: (text) => state.warnings.push(text),
      confirm: async () => false,
      setStatus: () => {},
      custom: (factory, options) => new Promise(resolve => {
        state.customCalls++;
        assert.equal(options.overlay, true);
        assert.deepEqual(options.overlayOptions, { width: '90%', maxHeight: '85%', anchor: 'center', margin: 1 });
        const tui = { terminal: { rows: 48, columns: 180 }, requestRender: () => { state.renderRequests++; } };
        const done = () => { state.overlay.component.dispose?.(); state.overlay = undefined; resolve(); };
        state.overlay = { tui, component: factory(tui, themes.theme, getKeybindings(), done) };
      }),
      setWidget: (key, factory, options) => {
        assert.equal(key, 'subagent', 'must not overwrite another extension widget');
        state.widgetUpdates++;
        state.widgets.get(key)?.dispose?.();
        if (factory) {
          assert.equal(options.placement, 'aboveEditor');
          const theme = { fg: (...args) => themes.theme.fg(...args) };
          state.widgets.set(key, factory({ requestRender: () => { state.renderRequests++; } }, theme));
        } else state.widgets.delete(key);
      },
    },
  };
  const emit = async (event) => { for (const handler of extension.handlers.get(event.type) ?? []) await handler(event, ctx); };
  async function record(message) {
    state.branch.push({ type: 'custom_message', id: `entry-${++entryId}`, ...structuredClone(message) });
    await emit({ type: 'message_end', message: { role: 'custom', ...message } });
  }
  runtime.sendMessage = (message, options) => {
    state.reports.push({ message: structuredClone(message), options });
    if (state.busy) state.queue.push(message);
    else void record(message);
  };
  const call = async (params, signal) => extension.tools.get('subagent').definition.execute('call', params, signal, undefined, ctx);
  const item = { state, ctx, bus, extension, call, emit, record, async drain() { for (const message of state.queue.splice(0)) await record(message); } };
  instances.push(item);
  await emit({ type: 'session_start', reason: 'startup' });
  return item;
}
function handoffEligibility(parent, { version = 1, sessionId = parent.state.id } = {}) {
  let answer;
  parent.bus.emit('subagent:handoff-eligibility', { version, sessionId, reply: value => { answer = value; } });
  return answer;
}
async function legacySnapshot(owner, name, { web = false, mcpServers = [], contextRead } = {}) {
  const id = randomUUID();
  const childDirectory = join(process.env.PI_CODING_AGENT_DIR, 'subagents', owner, id);
  await mkdir(childDirectory, { recursive: true });
  await writeFile(join(childDirectory, 'instructions.md'), `Saved legacy child instructions.${contextRead ? contextReadInstructions(contextRead) : ''}`);
  return { type: 'custom', customType: 'subagent-state', data: { id, owner, name, cwd: scratch, directory: childDirectory, requestedModel: 'test/chosen', model: 'test/chosen', state: 'closed', web, mcpServers, ...(contextRead ? { contextRead } : {}) } };
}
async function snapshot(parent, id) { return (await parent.call({ action: 'status', id })).details; }
function widget(parent, width = 240) { return parent.state.widgets.get('subagent').render(width); }
function view(parent, width = 240) { return widget(parent, width).join('\n').replace(/\x1b\[[0-9;]*m/g, ''); }
function inspect(parent) {
  const pending = parent.extension.commands.get('subagents').handler('', parent.ctx);
  const overlay = parent.state.overlay;
  assert(overlay, 'command opens the real custom component immediately');
  const screen = (width = 180) => overlay.component.render(width).map(stripTerminalSequences).join('\n');
  const key = (data) => { overlay.component.handleInput(data); return screen(); };
  screen();
  return { ...overlay, pending, screen, key };
}
async function stage(id, number) {
  const launch = (await logs()).filter(line => line.child === id && line.type === 'launch').at(-1);
  process.kill(launch.pid, 'SIGUSR2');
  await until(async () => (await logs()).some(line => line.child === id && line.type === 'transcript-stage' && line.stage === number));
}
async function stopAll(parent) { for (const child of (await parent.call({ action: 'status' })).details) await parent.call({ action: 'stop', id: child.id }); }
async function release(id) {
  await until(async () => (await logs()).some((line) => line.child === id && line.type === 'command' && line.command.type === 'prompt'));
  const launch = (await logs()).filter((line) => line.child === id && line.type === 'launch').at(-1);
  process.kill(launch.pid, 'SIGUSR1');
}

try {
  process.env.PI_CODING_AGENT_DIR = join(scratch, 'agent');
  process.env.TEST_SUBAGENT_LOG = join(scratch, 'rpc.jsonl');
  delete process.env.PI_SUBAGENT;
  await writeFile(process.env.TEST_SUBAGENT_LOG, '');
  process.argv[1] = join(directory, 'fake-pi.mjs');
  const parent = await instance();
  assert.deepEqual(handoffEligibility(parent), { version: 1, sessionId: parent.state.id, eligible: true });
  assert.equal(handoffEligibility(parent, { version: 2 }), undefined, 'unsupported requester gets no owner answer');
  assert.equal(handoffEligibility(parent, { sessionId: 'stale-owner' }), undefined, 'never answer for a different parent');
  assert.equal(parent.state.widgets.has('subagent'), false, 'empty sessions have no subagent widget');
  const emptyInspector = inspect(parent);
  assert.match(emptyInspector.screen(), /No subagents in this session/);
  emptyInspector.key('\x1b'); await emptyInspector.pending;
  assert.equal(parent.state.widgets.has('subagent'), false);
  const toolDescription = parent.extension.tools.get('subagent').definition.description;
  assert.match(toolDescription, /Continue independent work after acceptance/);
  assert.match(toolDescription, /end the current response/);
  assert.match(toolDescription, /Do not sleep, repeatedly query status/);
  // Rex research workers cannot bypass their no-further-agents boundary through native delegation.
  process.env.REX_RESEARCH_DIR = join(scratch, 'research-worker');
  await assert.rejects(parent.call({ action: 'spawn', name: 'nested', message: 'not allowed' }), /Research workers cannot/);
  await assert.rejects(parent.call({ action: 'send', id: 'unknown', message: 'not allowed' }), /Research workers cannot/);
  delete process.env.REX_RESEARCH_DIR;
  const resumedWorker = await instance({ branch: [{ type: 'custom', customType: 'rex-research-worker', data: { sessionId: 'resumed-worker' } }] });
  await assert.rejects(resumedWorker.call({ action: 'spawn', name: 'nested', message: 'not allowed' }), /Research workers cannot/);
  assert.equal((await logs()).length, 0, 'worker restrictions run before any RPC process launch');
  const startingOwner = await instance();
  process.env.TEST_SUBAGENT_READY_DELAY = '200';
  const startHeld = startingOwner.call({ action: 'spawn', name: 'starting-handoff', message: 'hold' });
  await until(async () => (await logs()).some(line => line.type === 'launch'), 'child RPC process starts');
  const startingChildren = (await startingOwner.call({ action: 'status' })).details;
  assert.equal(startingChildren[0].state, 'starting');
  assert.equal(handoffEligibility(startingOwner).eligible, false, 'starting RPC is not eligible before the ready handshake');
  await startHeld;
  delete process.env.TEST_SUBAGENT_READY_DELAY;
  await stopAll(startingOwner);
  // Keep the existing fixture assertions below scoped to their own child.
  await writeFile(process.env.TEST_SUBAGENT_LOG, '');
  const firstReceipt = await parent.call({ action: 'spawn', name: 'reader', message: 'before-acceptance' });
  const first = firstReceipt.details;
  assert.equal(first.accepted, true);
  assert.match(first.nextAction, /reports automatically resume you/);
  assert.match(first.nextAction, /Do not sleep, poll status/);
  assert.equal(JSON.parse(firstReceipt.content[0].text).nextAction, first.nextAction);
  const childInstructions = await readFile(join(first.directory, 'instructions.md'), 'utf8');
  assert.match(childInstructions, /return your final answer immediately/);
  assert.match(childInstructions, /If blocked, return the blocker and partial findings/);
  assert.match(childInstructions, /no separate notification is required/);
  assert.match(childInstructions, /files are deliverables, not completion signals/);
  await until(() => parent.state.reports.length === 1);
  assert.match(parent.state.reports[0].message.content, /Fast answer/);
  await until(async () => (await snapshot(parent, first.id)).sessionCost === 0.02, 'first assignment session cost');
  assert.deepEqual(parent.state.reports[0].options, { triggerTurn: true, deliverAs: 'followUp' });
  assert.equal((await snapshot(parent, first.id)).latest.delivery, 'delivered');
  assert.equal(handoffEligibility(parent).eligible, false, 'a live idle RPC child still belongs to this parent');
  assert.equal((await snapshot(parent, first.id)).model, 'test/chosen');
  assert.equal((await snapshot(parent, first.id)).thinkingLevel, 'high');
  const firstLaunch = (await logs()).find((line) => line.type === 'launch');
  assert(firstLaunch.args.includes('--approve'));
  for (const flag of ['--no-extensions', '--no-mcp', '--tools']) assert(!firstLaunch.args.includes(flag));
  assert(!firstLaunch.args.includes('--no-skills'), 'native skill discovery remains enabled');
  assert.equal(firstLaunch.subagent, '1');
  assert.equal(firstLaunch.protocol, '2');
  assert.equal(firstLaunch.args[firstLaunch.args.indexOf('--extension') + 1], join(directory, '../index.ts'));
  assert.deepEqual(first.startup, { version: 2, resourceArgs: [] });
  assert(!Object.hasOwn(first, 'web'));
  assert(!Object.hasOwn(first, 'mcpServers'));
  assert(!firstLaunch.args.includes('--no-session'));
  assert.equal((await stat((await snapshot(parent, first.id)).latest.resultPath)).mode & 0o777, 0o600);

  const nextReceipt = await parent.call({ action: 'send', id: first.id, message: 'next assignment' });
  assert.equal(nextReceipt.details.accepted, true);
  assert.equal(nextReceipt.details.nextAction, first.nextAction);
  assert.equal(JSON.parse(nextReceipt.content[0].text).nextAction, first.nextAction);
  await until(() => parent.state.reports.length === 2);
  assert.match(parent.state.reports.at(-1).message.content, /Assignment 2/);
  await until(async () => (await snapshot(parent, first.id)).sessionCost === 0.04, 'send accumulates session cost rather than replacing it');
  await parent.call({ action: 'stop', id: first.id });
  assert.equal((await snapshot(parent, first.id)).state, 'closed');
  assert.equal(handoffEligibility(parent).eligible, true, 'closed historical children alone permit handoff');
  await parent.call({ action: 'send', name: 'reader', message: 'remember conversation' });
  await until(() => parent.state.reports.length === 3);
  assert.match(parent.state.reports.at(-1).message.content, /Assignment 3/, 'stop/reopen keeps history');
  await until(async () => (await snapshot(parent, first.id)).sessionCost === 0.06, 'reopened process retains full conversation cost');

  const before = (await logs()).length;
  for (const params of [
    { name: 'reader', message: 'duplicate' }, { name: 'bad', message: 'x', model: 'test/missing' },
    { name: 'bad', message: 'x', model: 'test/unsafe-router' }, { name: 'bad', message: 'x', cwd: 'missing-directory' },
    { name: 'bad', message: ' ' }, { id: 'unexpected', name: 'bad', message: 'x' },
  ]) await assert.rejects(parent.call({ action: 'spawn', ...params }));
  assert.equal((await logs()).length, before, 'invalid inputs do not launch processes');
  const agentDir = process.env.PI_CODING_AGENT_DIR;
  await writeFile(join(scratch, 'not-a-directory'), 'blocked');
  process.env.PI_CODING_AGENT_DIR = join(scratch, 'not-a-directory');
  try {
    await assert.rejects(parent.call({ action: 'spawn', name: 'disk-error', message: 'x' }), /ENOTDIR/);
    assert.equal((await parent.call({ action: 'status', name: 'disk-error' })).details.state, 'failed', 'filesystem failure releases its slot');
  } finally { process.env.PI_CODING_AGENT_DIR = agentDir; }
  await parent.emit({ type: 'message_end', message: { role: 'custom', customType: 'subagent-report' } });
  const aborted = new AbortController(); aborted.abort();
  await assert.rejects(parent.call({ action: 'spawn', name: 'cancelled', message: 'x' }, aborted.signal));
  await assert.rejects(parent.call({ action: 'send', id: first.id, message: 'x', model: 'test/explicit' }), /spawn-only/);

  parent.state.busy = true;
  const heldController = new AbortController();
  const held = (await parent.call({ action: 'spawn', name: 'held', message: 'artifact-hold' }, heldController.signal)).details;
  await until(async () => (await logs()).some((line) => line.child === held.id && line.type === 'artifact-written'));
  assert.match(await readFile(join(held.directory, 'requested-report.md'), 'utf8'), /before settlement/);
  assert(!parent.state.reports.some((item) => item.message.details.childId === held.id), 'an artifact is not a completion signal');
  assert.equal(handoffEligibility(parent).eligible, false, 'active children refuse handoff');
  heldController.abort();
  assert.equal((await snapshot(parent, held.id)).state, 'running', 'parent abort after acceptance leaves child working');
  await assert.rejects(parent.call({ action: 'send', id: held.id, message: 'overlap' }), /busy/);
  const other = (await parent.call({ action: 'spawn', name: 'other', message: 'normal', model: 'test/explicit' })).details;
  await until(() => parent.state.reports.some((item) => item.message.details.childId === other.id));
  assert.equal((await snapshot(parent, other.id)).latest.delivery, 'queued');
  const stopping = parent.call({ action: 'stop', id: held.id });
  assert.equal(handoffEligibility(parent).eligible, false, 'stopping is not closed');
  await assert.rejects(parent.call({ action: 'send', id: held.id, message: 'race with stop' }), /busy/);
  await stopping;
  assert.equal((await snapshot(parent, held.id)).latest.outcome, 'cancelled');
  assert.equal((await snapshot(parent, held.id)).state, 'closed');
  assert.equal((await snapshot(parent, other.id)).model, 'test/explicit');
  await parent.drain();
  assert.equal((await snapshot(parent, other.id)).latest.delivery, 'delivered');
  parent.state.busy = false;
  await stopAll(parent);
  assert.equal(handoffEligibility(parent).eligible, true, 'delivered reports and closed children permit handoff');

  const retry = (await parent.call({ action: 'spawn', name: 'retry', message: 'retry' })).details;
  await until(async () => (await logs()).some((line) => line.child === retry.id && line.type === 'waiting-for-retry'));
  assert.equal((await snapshot(parent, retry.id)).state, 'running');
  assert(!parent.state.reports.some((item) => item.message.details.childId === retry.id), 'agent_end is not completion');
  await release(retry.id);
  await until(() => parent.state.reports.some((item) => item.message.details.childId === retry.id));
  const recovered = await snapshot(parent, retry.id);
  assert.equal(recovered.latest.outcome, 'completed');
  assert.equal(recovered.latest.usage.tokens, 24);
  assert.match(await readFile(recovered.latest.resultPath, 'utf8'), /Recovered after retry/);
  await stopAll(parent);

  for (const [name, task, expected] of [['error', 'error', 'failed'], ['crash', 'crash', 'failed'], ['malformed', 'malformed', 'failed'], ['handled', 'handled', 'failed']]) {
    const child = (await parent.call({ action: 'spawn', name, message: task })).details;
    await until(() => parent.state.reports.some((item) => item.message.details.childId === child.id));
    assert.equal((await snapshot(parent, child.id)).latest.outcome, expected);
    await parent.call({ action: 'stop', id: child.id });
  }
  const mismatch = await parent.call({ action: 'spawn', name: 'mismatch', message: 'x', model: 'test/mismatch' });
  assert.equal(mismatch.isError, true);
  assert.equal(mismatch.details.accepted, false);
  assert.match(mismatch.details.error, /mismatch/);
  assert(!(await logs()).some((line) => line.child === mismatch.details.id && line.command?.type === 'prompt'));

  for (const task of ['unicode', 'approval', 'large']) {
    const child = (await parent.call({ action: 'spawn', name: task, message: task })).details;
    await until(() => parent.state.reports.some((item) => item.message.details.childId === child.id));
    const report = parent.state.reports.find((item) => item.message.details.childId === child.id).message;
    if (task === 'unicode') assert.match(report.content, /雪☃️\u2028line\u2029paragraph/);
    if (task === 'approval') assert.match(report.content, /Approval denied: true/);
    if (task === 'large') {
      assert(report.content.length < 9500);
      assert.match(report.content, /truncated/);
      assert((await readFile((await snapshot(parent, child.id)).latest.resultPath, 'utf8')).includes('X'.repeat(12000)));
    }
    await parent.call({ action: 'stop', id: child.id });
  }

  const flagged = await instance({ flag: 'openai/gpt-6.1-sol' });
  const profile = (await flagged.call({ action: 'spawn', name: 'physical', message: 'normal' })).details;
  assert.equal(profile.model, 'openai/gpt-6.1-sol');
  assert.equal(profile.requestedModel, 'openai/gpt-6.1-sol');
  assert.equal(profile.thinkingLevel, 'off', 'explicit/flagged physical models use normal child thinking defaults');
  assert.match(view(flagged), /physical · gpt-6\.1-sol · ctx (?:\?|\d+%) · ~\$/);
  assert.doesNotMatch(view(flagged), /openai\//);
  await stopAll(flagged);

  // Only ordinary runtime-origin send_message errors fail the active run.
  const deliveryParent=await instance();
  const deliveryChild=(await deliveryParent.call({action:'spawn',name:'runtime-delivery-fault',message:'delivery-fault'})).details;
  await until(()=>deliveryParent.state.reports.length===1,'runtime delivery failure report');
  const deliverySummary=(await snapshot(deliveryParent,deliveryChild.id)).latest;
  assert.equal(deliverySummary.outcome,'failed');
  assert.match(deliverySummary.error,/Runtime message delivery failed.*uncorrelated send_message/);
  assert(deliverySummary.error.length<=1000);
  const deliveryFile=await readFile(deliverySummary.resultPath,'utf8');
  assert.match(deliveryFile,/Preserved native answer before delivery failure/);
  assert(deliveryFile.split('## Diagnostic\n\n')[1].split('\n\n## Answer')[0].length<=1000);
  const deliveryPid=(await logs()).find(row=>row.type==='launch' && row.child===deliveryChild.id).pid;
  await until(()=>{try {process.kill(deliveryPid,0);return false;} catch(error) {assert.equal(error.code,'ESRCH');return true;}},'failed transport closes');
  assert.equal((await deliveryParent.call({action:'send',id:deliveryChild.id,message:'normal explicit recovery'})).details.accepted,true);
  await until(()=>deliveryParent.state.reports.length===2);
  assert.equal((await snapshot(deliveryParent,deliveryChild.id)).latest.outcome,'completed');
  await stopAll(deliveryParent);
  const nonfatalParent=await instance();
  for(const qualifier of ['extension-origin','other-event']) {
    const child=(await nonfatalParent.call({action:'spawn',name:qualifier,message:`nonfatal-delivery ${qualifier}`})).details;
    await until(async()=>(await snapshot(nonfatalParent,child.id)).latest.outcome==='completed');
    assert.match((await snapshot(nonfatalParent,child.id)).latest.error,/Nonfatal delivery diagnostic/);
  }
  await stopAll(nonfatalParent);

  // CLI choices are captured, not arbitrary argv or unknown flag values.
  const originalArgs = [...process.argv];
  const overrideCwd=join(scratch,'cli-override-target');await mkdir(overrideCwd);
  try {
    for (const extra of [['--provider-boolean','POSITIONAL_SECRET'],['--provider-token=VALUE_SECRET'],['--agent-dir=VALUE_SECRET'],['--agent-dir','--','--provider-token=VALUE_SECRET']]) {
      process.argv.splice(2,process.argv.length,...extra);
      const beforeChildren = (await parent.call({action:'status'})).details.length;
      const beforeLaunches = (await logs()).length;
      await assert.rejects(parent.call({action:'spawn',name:'unknown-cli',message:'normal',cwd:extra[0].includes('=')?overrideCwd:scratch}),error=>{
        assert.match(error.message,/extension-specific CLI overrides/);
        assert.doesNotMatch(error.message,/POSITIONAL_SECRET|VALUE_SECRET|provider-token|provider-boolean/);return true;
      });
      assert.equal((await parent.call({action:'status'})).details.length,beforeChildren);
      assert.equal((await logs()).length,beforeLaunches);
      const reopen = await parent.call({action:'send',id:first.id,message:'must not submit'});
      assert.equal(reopen.isError,true);
      assert.equal((await logs()).length,beforeLaunches,'unknown flags block reopen before process/task effects');
    }
    process.argv.splice(2,process.argv.length,'--extension','./synthetic-cli.ts','--tools','read,bash','--exclude-tools','write','--no-mcp','--no-context-files','--api-key','API_SECRET','--system-prompt','PARENT_PROMPT','--session','PARENT_SESSION','--agent-dir','AGENT_DIR_VALUE','--agent-dir','--provider-directory-named-value','--','--extension','POST_BOUNDARY_EXTENSION','--provider-token=BOUNDARY_SECRET','--agent-dir');
    const effectiveAgentDir=process.env.PI_CODING_AGENT_DIR;
    const resources = await instance({flag:'test/explicit'});
    const resourceReceipt = await resources.call({action:'spawn',name:'resources',message:'normal'});
    assert.equal(resourceReceipt.details.accepted,true,'core --agent-dir pairs and post-- messages must not block spawn');
    const configured=resourceReceipt.details;
    assert.deepEqual(configured.startup,{version:2,resourceArgs:['--tools','read,bash','--exclude-tools','write','--no-mcp','--no-context-files','--extension',resolve(process.cwd(),'synthetic-cli.ts')]});
    await until(()=>resources.state.reports.length===1);
    const argv=(await logs()).find(row=>row.type==='launch' && row.child===configured.id).args;
    assert.equal(argv[argv.indexOf('--subagent-model')+1],'test/explicit','manager flag is forwarded transiently from typed getFlag');
    assert.doesNotMatch(JSON.stringify(configured.startup)+JSON.stringify(argv),/API_SECRET|PARENT_PROMPT|PARENT_SESSION|AGENT_DIR_VALUE|provider-directory-named-value|POST_BOUNDARY_EXTENSION|BOUNDARY_SECRET|--agent-dir/);
    assert.equal(process.env.PI_CODING_AGENT_DIR,effectiveAgentDir,'raw core preprocessing must not mutate the effective environment');
    await stopAll(resources);
    const resourceReopen=await resources.call({action:'send',id:configured.id,message:'normal core-agent-dir reopen'});
    assert.equal(resourceReopen.details.accepted,true,'--agent-dir must not block an ordinary process reopen');
    await until(()=>resources.state.reports.length===2);
    assert.deepEqual((await snapshot(resources,configured.id)).startup,configured.startup);
    const reopenedArgv=(await logs()).filter(row=>row.type==='launch' && row.child===configured.id).at(-1).args;
    assert.doesNotMatch(JSON.stringify(reopenedArgv),/AGENT_DIR_VALUE|provider-directory-named-value|POST_BOUNDARY_EXTENSION|BOUNDARY_SECRET|--agent-dir/);
    await stopAll(resources);
    process.argv.splice(0,process.argv.length,...originalArgs);
    for (const bad of [{version:3,resourceArgs:[]},{version:2,resourceArgs:['--api-key','not-allowed']},{version:2,resourceArgs:[],extra:true}]) {
      const branch=structuredClone(resources.state.branch);
      for(const row of branch) if(row.data?.id===configured.id) row.data.startup=bad;
      const restored=await instance({id:resources.state.id,branch});
      const beforeLaunches=(await logs()).length;
      const result=await restored.call({action:'send',id:configured.id,message:'invalid snapshot'});
      assert.equal(result.isError,true);
      assert.equal((await logs()).length,beforeLaunches);
    }
    const mixedBranch=structuredClone(resources.state.branch);
    for(const row of mixedBranch) if(row.data?.id===configured.id) row.data.web=false;
    const mixed=await instance({id:resources.state.id,branch:mixedBranch});
    assert.match((await mixed.call({action:'send',id:configured.id,message:'mixed'})).details.error,/legacy capability restrictions/);
  } finally { process.argv.splice(0,process.argv.length,...originalArgs); }

  // A root TUI turn abort leaves accepted workers' active and queued dialogs alone.
  const abortDialogs = await instance();
  const abortModals = [];
  abortDialogs.ctx.ui.confirm = (_title, _message, options) => new Promise(resolve => {
    const modal = { signal: options.signal, answer: resolve };
    options.signal.addEventListener('abort', () => resolve(undefined), { once: true });
    abortModals.push(modal);
  });
  const activeDialogRun = abortDialogs.call({ action: 'spawn', name: 'active-on-abort', message: 'dialog-confirm' });
  await until(() => abortModals.length === 1);
  const queuedDialogRun = abortDialogs.call({ action: 'spawn', name: 'queued-on-abort', message: 'dialog-confirm' });
  await until(() => abortDialogs.state.warnings.length === 2, 'second dialog queued');
  await abortDialogs.emit({ type: 'agent_settled', aborted: true });
  assert.equal(abortModals[0].signal.aborted, false, 'root turn abort does not dismiss the active child dialog');
  assert.equal(abortModals.length, 1, 'queued dialog still waits behind the active dialog');
  assert.equal(abortDialogs.state.reports.length, 0);
  abortModals[0].answer(false);
  await until(() => abortModals.length === 2, 'queued dialog survives root abort and opens normally');
  assert.equal(abortModals[1].signal.aborted, false);
  abortModals[1].answer(false);
  const dialogReceipts = await Promise.all([activeDialogRun, queuedDialogRun]);
  await until(() => abortDialogs.state.reports.length === 2);
  for (const receipt of dialogReceipts) {
    const replies = (await logs()).filter(row => row.child === receipt.details.id && row.command?.type === 'extension_ui_response');
    assert.equal(replies.length, 1);
    assert.equal(replies[0].command.confirmed, false);
    assert.notEqual(replies[0].command.cancelled, true, 'only the human answer reaches either worker');
  }
  await stopAll(abortDialogs);

  // Dialogs are FIFO and owner/run/request fenced; waiting never blocks stdout.
  const dialogParent=await instance();
  const modals=[];
  let activeModals=0;
  for(const method of ['confirm','select','input','editor']) dialogParent.ctx.ui[method]=(...args)=>new Promise(resolve=>{
    activeModals++;
    const options=args.at(-1);
    const item={method,args,answer:value=>{if(item.answered)return;item.answered=true;activeModals--;resolve(value);}};
    if(options?.signal) options.signal.addEventListener('abort',()=>item.answer(undefined),{once:true});
    modals.push(item);
    assert.equal(activeModals,1,'only one direct modal is displayed');
  });
  const confirmRun=dialogParent.call({action:'spawn',name:'confirm-owner',message:'dialog-confirm'});
  await until(()=>modals.length===1);
  const timedRun=dialogParent.call({action:'spawn',name:'queued-timeout',message:'dialog-input timeout'});
  await until(()=>dialogParent.state.warnings.length>=2,'RPC notifications continue while first dialog waits');
  await timedRun;
  assert.equal(modals.length,1,'expired queued input never displays');
  assert.match(modals[0].args[0],/confirm-owner.*Synthetic question/);
  assert.equal(modals[0].args[1],'Allow synthetic operation?');
  // A real outstanding prompt RPC must retain its remaining budget during a
  // human wait longer than COMMAND_TIMEOUT. Do not shorten the production clock.
  await delay(31_000);
  assert.equal(dialogParent.state.reports.length,1,'the 30-second RPC budget is paused during the human wait');
  modals[0].answer(false);
  await confirmRun;
  await until(()=>dialogParent.state.reports.length===2);
  for(const report of dialogParent.state.reports) {
    assert.match(report.message.content,/Synthetic diagnostic survives/);
    const nativeFile=await readFile(report.message.details.resultPath,'utf8');
    assert.match(nativeFile,/Synthetic diagnostic survives/);
  }
  for(const method of ['select','input','editor']) {
    const count=modals.length;
    const run=dialogParent.call({action:'spawn',name:`${method}-owner`,message:`dialog-${method}`});
    await until(()=>modals.length===count+1);
    const modal=modals.at(-1);
    if(method==='select') assert.deepEqual(modal.args[1],['A','B']);
    if(method==='input') assert.equal(modal.args[1],'placeholder');
    if(method==='editor') assert.equal(modal.args[1],'SECRET_PREFILL');
    modal.answer(method==='select'?'B':'synthetic answer');
    const receipt=await run;
    await until(()=>dialogParent.state.reports.some(row=>row.message.details.childId===receipt.details.id));
    await dialogParent.call({action:'stop',id:receipt.details.id});
  }
  await stopAll(dialogParent);
  const editorCount=modals.length;
  const editorRun=dialogParent.call({action:'spawn',name:'editor-stop',message:'dialog-editor'});
  await until(()=>modals.length===editorCount+1);
  const editorId=(await dialogParent.call({action:'status',name:'editor-stop'})).details.id;
  const stopStarted=Date.now();
  await dialogParent.call({action:'stop',id:editorId});
  assert(Date.now()-stopStarted<2500,'stop releases paused RPC budgets without awaiting editor dismissal');
  await editorRun;
  const reopenedEditor=await dialogParent.call({action:'send',id:editorId,message:'normal after editor stop'});
  assert.equal(reopenedEditor.details.accepted,true);
  await until(()=>dialogParent.state.reports.some(row=>row.message.details.runId===reopenedEditor.details.runId),'reopened editor owner finishes independently');
  const beforeLate=(await logs()).filter(row=>row.child===editorId && row.command?.type==='extension_ui_response').length;
  modals.at(-1).answer('LATE EDITOR ANSWER');
  await delay(20);
  assert.equal((await logs()).filter(row=>row.child===editorId && row.command?.type==='extension_ui_response').length,beforeLate,'late editor answer cannot reach a closed/reopened request');
  assert.doesNotMatch(JSON.stringify(dialogParent.state.branch),/SECRET_PREFILL|LATE EDITOR ANSWER|synthetic answer/);
  await stopAll(dialogParent);
  const noUI=await instance();noUI.ctx.hasUI=false;
  const deniedUI=await noUI.call({action:'spawn',name:'no-supported-ui',message:'dialog-confirm'});
  await until(()=>noUI.state.reports.length===1);
  assert.match(noUI.state.reports[0].message.content,/no supported owner UI/);
  await stopAll(noUI);
  const navigationDialogs=await instance();
  let dismissed=0;
  navigationDialogs.ctx.ui.confirm=(_title,_message,options)=>new Promise(resolve=>options.signal.addEventListener('abort',()=>{dismissed++;resolve(false);},{once:true}));
  const navigating=navigationDialogs.call({action:'spawn',name:'navigation-dialog',message:'dialog-confirm'});
  await until(()=>navigationDialogs.state.warnings.length===1,'dialog is active before navigation');
  const navigationBranch=structuredClone(navigationDialogs.state.branch);
  navigationDialogs.state.branch=[];
  await navigationDialogs.emit({type:'session_tree',newLeafId:null});
  await navigating;
  assert.equal(dismissed,1,'navigation dismisses owned cancellable direct dialog');
  assert.equal(navigationDialogs.state.reports.length,0,'abandoned runtime cannot report a stale answer');
  const reopenedDialog=await instance({id:navigationDialogs.state.id,branch:navigationBranch});
  const reopenedReceipt=await reopenedDialog.call({action:'send',name:'navigation-dialog',message:'normal after navigation'});
  assert.equal(reopenedReceipt.details.accepted,true);
  await until(()=>reopenedDialog.state.reports.length===1);
  await stopAll(reopenedDialog);
  process.env.TEST_SUBAGENT_STARTUP_DIALOG='1';
  try {
    const before=modals.length;
    const started=Date.now();
    const blocked=await dialogParent.call({action:'spawn',name:'startup-modal',message:'must not submit'});
    assert.equal(blocked.isError,true);
    assert.match(blocked.details.error,/blocking startup dialog before get_state/);
    assert(Date.now()-started<2500,'startup prerequisite fails immediately, not after get_state timeout');
    assert.equal(modals.length,before);
    assert(!(await logs()).some(row=>row.child===blocked.details.id && row.command?.type==='prompt'));
  } finally { delete process.env.TEST_SUBAGENT_STARTUP_DIALOG; }

  // Ordinary delegation must work even with no optional Context source.
  const contextPackage = process.env.CONTEXT_PACKAGE_DIR?.trim();
  delete process.env.CONTEXT_PACKAGE_DIR;
  const copiedExtensions = join(scratch, 'copied-extensions'); await mkdir(copiedExtensions);
  await cp(join(directory, '..'), join(copiedExtensions, 'subagent'), { recursive: true });
  await cp(join(directory, '../../lib'), join(copiedExtensions, 'lib'), { recursive: true });
  const optional = await instance({ entry: join(copiedExtensions, 'subagent/index.ts') });
  const noContext = await optional.call({ action: 'spawn', name: 'without-context', message: 'normal' });
  assert.equal(noContext.details.accepted, true);
  await until(() => optional.state.reports.length === 1); await stopAll(optional);
  for (const removed of [{ web: false }, { mcpServers: [] }, { contextArtifacts: [] }]) {
    await assert.rejects(optional.call({ action: 'spawn', name: 'removed', message: 'normal', ...removed }), /were removed/);
  }

  // Opt-in external integration: actual launch, generated wrapper, real SDK and SQLite.
  if (contextPackage) {
    process.env.CONTEXT_PACKAGE_DIR = resolve(contextPackage);
    const { create, saveArtifact } = await import(pathToFileURL(join(process.env.CONTEXT_PACKAGE_DIR, 'src/core/index.ts')));
    const contextStore = join(scratch, 'assigned-context', 'context.sqlite');
    await mkdir(dirname(contextStore));
    process.env.CONTEXT_STORE_PATH = contextStore;
    const source = await create(contextStore, 'project', 'Synthetic source', 'Scoped source fixtures');
    const docMetadata = { title: 'UNTRUSTED-CATALOG-TITLE', kind: 'design', description: 'UNTRUSTED-CATALOG-DESCRIPTION', lifecycle: 'current', required: false, applies_to: [] };
    let sourceDocs = await saveArtifact(contextStore, source.todo.id, 1, { ...docMetadata, body: 'First assigned body' });
    sourceDocs = await saveArtifact(contextStore, source.todo.id, sourceDocs.todo.revision, { ...docMetadata, body: 'Second independent body' });
    const assignedTargets = sourceDocs.documents.filter(a => a.role === 'topic').map(a => ({ id: source.todo.id, artifact_id: a.id, expected_version: a.current_version }));
    assert.equal(assignedTargets.length, 2, 'API4 fixtures expose two independent topics');
    const { createAgentSession, SessionManager, SettingsManager, ModelRuntime } = await import(pathToFileURL(join(root, 'dist/index.js')));
    const modelRuntime = await ModelRuntime.create({ authPath: join(scratch, 'reader-auth.json'), modelsPath: null, modelsStorePath: join(scratch, 'reader-models.json'), allowModelNetwork: false });
    const scopedOwner = randomUUID();
    const scopedBranch = [];
    for (const [index, target] of assignedTargets.entries()) scopedBranch.push(await legacySnapshot(scopedOwner, `scoped-${index}`, { contextRead: await prepareContextArtifacts([target]) }));
    const scoped = await instance({ id: scopedOwner, branch: scopedBranch });
    const scopedChildren = [];
    for (const [index] of assignedTargets.entries()) {
      const receipt = await scoped.call({ action: 'send', name: `scoped-${index}`, message: 'normal' });
      assert.equal(receipt.details.accepted, true);
      scopedChildren.push(receipt.details);
    }
    await until(() => scoped.state.reports.length === 2);
    async function loadedReader(child) {
      const args = (await logs()).filter(line => line.type === 'launch' && line.child === child.id).at(-1).args;
      const tools = args[args.indexOf('--tools') + 1].split(',');
      assert(tools.includes('context_document'));
      assert(!tools.includes('context_project_artifact'));
      const path = args.flatMap((arg, index) => arg === '--extension' ? [args[index + 1]] : []).find(path => path.endsWith('context-reader.ts'));
      assert(path, 'actual launch explicitly includes scoped wrapper');
      clearExtensionCache();
      const loaded = await loadExtensions([path], scratch, undefined, createExtensionRuntime());
      assert.deepEqual(loaded.errors, []);
      assert.equal(loaded.extensions.length, 1);
      assert.deepEqual([...loaded.extensions[0].tools.keys()], ['context_document']);
      // Feed the actual launch --tools value and generated wrapper into the real
      // SDK registry. Direct definition.execute alone misses its allowlist filter.
      const resourceLoader = {
        getExtensions: () => loaded,
        getSkills: () => ({ skills: [], diagnostics: [] }),
        getPrompts: () => ({ prompts: [], diagnostics: [] }),
        getThemes: () => ({ themes: [], diagnostics: [] }),
        getAgentsFiles: () => ({ agentsFiles: [] }),
        getSystemPrompt: () => undefined, getSystemPromptSource: () => undefined,
        getAppendSystemPrompt: () => [], getAppendSystemPromptSources: () => [],
        extendResources: () => {}, reload: async () => {},
      };
      async function selectedSession(allowlist) {
        const { session } = await createAgentSession({
          cwd: scratch, agentDir: process.env.PI_CODING_AGENT_DIR,
          modelRuntime, resourceLoader, tools: allowlist,
          sessionManager: SessionManager.inMemory(scratch),
          settingsManager: SettingsManager.inMemory({ cacheWarming: 'off' }),
        });
        readerSessions.push(session);
        return session;
      }
      const session = await selectedSession(tools);
      assert(session.getActiveToolNames().includes('context_document'), 'actual launcher allowlist enables the API4 reader');
      const selected = session.agent.state.tools.find(tool => tool.name === 'context_document');
      assert(selected, 'reader is executable in the SDK agent registry');
      const mismatched = await selectedSession(tools.map(name => name === 'context_document' ? 'context_project_artifact' : name));
      assert(!mismatched.getActiveToolNames().includes('context_document'), 'old API3 allowlist cannot enable the renamed reader');
      assert(!mismatched.agent.state.tools.some(tool => tool.name === 'context_document'));
      mismatched.dispose();
      return { path, read: input => selected.execute('scoped-read', { action: 'read', ...input }) };
    }
    for (const [index, child] of scopedChildren.entries()) {
      const reader = await loadedReader(child);
      assert.equal((await reader.read(assignedTargets[index])).structuredContent.body, index ? 'Second independent body\n' : 'First assigned body\n');
      await assert.rejects(reader.read(assignedTargets[1 - index]), /outside the assigned scope/);
      await assert.rejects(reader.read({ ...assignedTargets[index], expected_version: undefined }), /expected_version/);
      await assert.rejects(reader.read({ ...assignedTargets[index], expected_version: assignedTargets[1 - index].expected_version }), /outside the assigned scope/);
      const bounded = (await reader.read({ ...assignedTargets[index], offset: 2, limit: 5 })).structuredContent;
      assert.equal(bounded.body, (index ? 'Second independent body\n' : 'First assigned body\n').slice(2, 7));
      assert.equal(bounded.next_offset, 7);
      await assert.rejects(reader.read({ ...assignedTargets[index], limit: 12001 }), /Invalid artifact page/);
      for (const action of ['save', 'set_context_state']) await assert.rejects(reader.read({ ...assignedTargets[index], action }), /Only assigned artifact reads/);
      const instructions = await readFile(join(child.directory, 'instructions.md'), 'utf8');
      assert(instructions.includes(JSON.stringify(assignedTargets[index])));
      assert.match(instructions, /using context_document action read/);
      assert.doesNotMatch(instructions, /context_project_artifact/);
      assert.doesNotMatch(instructions, /UNTRUSTED-CATALOG/);
    }
    const fixed = scopedChildren[0];
    for (const action of ['send', 'status', 'stop']) await assert.rejects(scoped.call({ action, id: fixed.id, message: 'normal', contextArtifacts: [assignedTargets[1]] }), /were removed/);
    await scoped.call({ action: 'send', id: fixed.id, message: 'normal idle continuation' });
    await until(() => scoped.state.reports.length === 3);
    assert.deepEqual((await snapshot(scoped, fixed.id)).contextRead, fixed.contextRead);
    await stopAll(scoped);
    sourceDocs = await saveArtifact(contextStore, source.todo.id, sourceDocs.todo.revision, { ...docMetadata, id: assignedTargets[0].artifact_id, expected_version: assignedTargets[0].expected_version, body: 'NEW BODY NOT AUTHORIZED' });
    await assert.rejects(prepareContextArtifacts([assignedTargets[0]]), /changed/);
    process.env.CONTEXT_STORE_PATH = join(scratch, 'changed-parent-environment', 'context.sqlite');
    scoped.ctx.cwd = join(scratch, 'different-cwd'); await mkdir(scoped.ctx.cwd);
    const firstWrapper = join(fixed.directory, 'context-reader.ts');
    await writeFile(firstWrapper, 'throw new Error("RETAINED WRAPPER MUST NOT RUN");');
    const staleReopen = await scoped.call({ action: 'send', id: fixed.id, message: 'normal explicit pinned parent snapshot fallback' });
    assert.equal(staleReopen.details.accepted, true);
    await until(() => scoped.state.reports.length === 4);
    assert.deepEqual((await snapshot(scoped, fixed.id)).contextRead, fixed.contextRead);
    const staleReader = await loadedReader(fixed);
    await assert.rejects(staleReader.read(assignedTargets[0]), /changed.*parent/);
    assert.doesNotMatch(await readFile(firstWrapper, 'utf8'), /RETAINED WRAPPER/);
    await stopAll(scoped);
    await rename(contextStore, `${contextStore}-unavailable`);
    const restoredScoped = await instance({ id: scoped.state.id, branch: scoped.state.branch });
    const missingReopen = await restoredScoped.call({ action: 'send', id: fixed.id, message: 'normal accessible parent file fallback' });
    assert.equal(missingReopen.details.accepted, true, 'restore/reopen does not touch unavailable store');
    await until(() => restoredScoped.state.reports.length === 1);
    const unavailableReader = await loadedReader(fixed); // Factory registration remains store-independent.
    await assert.rejects(unavailableReader.read(assignedTargets[0]), /ENOENT/);
    assert.deepEqual((await snapshot(restoredScoped, fixed.id)).contextRead, fixed.contextRead);
    await stopAll(restoredScoped);
    const malformedBranch = structuredClone(scoped.state.branch);
    for (const row of malformedBranch) if (row.customType === 'subagent-state' && row.data.id === fixed.id) row.data.contextRead.protocol = 'unsupported-v99';
    const malformed = await instance({ id: scoped.state.id, branch: malformedBranch });
    const malformedResult = await malformed.call({ action: 'send', id: fixed.id, message: 'normal' });
    assert.equal(malformedResult.isError, true); assert.match(malformedResult.details.error, /Unsupported.*protocol/);
    // Real wrapper load errors are fatal at the host boundary; fake CLI deliberately does not emulate loading.
    await writeFile(firstWrapper, `import { scopedArtifactReader } from ${JSON.stringify(join(process.env.CONTEXT_PACKAGE_DIR, 'src/pi/reader.ts'))}; export default scopedArtifactReader({protocol:'unsupported'});`);
    clearExtensionCache();
    const failedReader = await loadExtensions([firstWrapper], scratch, undefined, createExtensionRuntime());
    assert.equal(failedReader.errors.length, 1); assert.equal(failedReader.extensions.length, 0);
    // Installed-style adjacency: public adapter symlink, not a copied domain implementation.
    await symlink(join(process.env.CONTEXT_PACKAGE_DIR, 'src/pi'), join(copiedExtensions, 'context'), 'dir');
    await rename(`${contextStore}-unavailable`, contextStore); process.env.CONTEXT_STORE_PATH = contextStore;
    const adjacentSnapshot = await legacySnapshot(optional.state.id, 'copied-with-context', { contextRead: await prepareContextArtifacts([assignedTargets[1]]) });
    delete process.env.CONTEXT_PACKAGE_DIR;
    const adjacent = await instance({ id: optional.state.id, branch: [adjacentSnapshot], entry: join(copiedExtensions, 'subagent/index.ts') });
    const copied = await adjacent.call({ action: 'send', name: 'copied-with-context', message: 'normal' });
    assert.equal(copied.details.accepted, true);
    await until(() => adjacent.state.reports.length === 1);
    const copiedReader = await loadedReader(copied.details);
    assert.equal((await copiedReader.read(assignedTargets[1])).structuredContent.body, 'Second independent body\n');
    await stopAll(optional);
    process.env.CONTEXT_PACKAGE_DIR = resolve(contextPackage);
    console.log('PASS: standalone Context package-root and adjacent reader integration through SDK/SQLite.');
  } else console.log('SKIP: standalone Context reader integration (set CONTEXT_PACKAGE_DIR to opt in).');

  // Real selected-server MCP connection and resource paths, with no user configs/providers.
  const mcpLog = join(scratch, 'mcp-connections.txt');
  await writeFile(mcpLog, '');
  const mcpFile = join(process.env.PI_CODING_AGENT_DIR, 'mcp.json');
  const server = (name, extra = {}) => ({ command: process.execPath, args: [join(directory, 'fake-mcp.mjs'), name, mcpLog], ...extra });
  await writeFile(mcpFile, JSON.stringify({ mcpServers: { allowed: server('allowed'), excluded: server('excluded'), disabled: server('disabled', { enabled: false }) } }));
  const mcpBefore = await readFile(mcpFile, 'utf8');
  for (const name of ['missing', 'disabled']) {
    const owner = randomUUID();
    const saved = await legacySnapshot(owner, name, { mcpServers: [name] });
    const restored = await instance({ id: owner, branch: [saved] });
    const receipt = await restored.call({ action: 'send', name, message: 'normal' });
    assert.equal(receipt.isError, true);
    assert.match(receipt.details.error, /unknown or disabled/);
  }
  const legacyOwner = randomUUID();
  const legacyResearch = await legacySnapshot(legacyOwner, 'web-research', { web: true, mcpServers: ['allowed'] });
  const capabilities = await instance({ id: legacyOwner, branch: [legacyResearch] });
  const webPath = join(directory, '../../web-search/index.ts');
  const research = (await capabilities.call({ action: 'send', name: 'web-research', message: 'normal' })).details;
  await until(() => capabilities.state.reports.length === 1);
  const researchArgs = (await logs()).find(line => line.type === 'launch' && line.child === research.id).args;
  assert(researchArgs.includes(webPath));
  assert(researchArgs.includes('read,bash,edit,write,grep,find,ls,codemode,web_search'));
  assert.equal(research.web, true);
  assert.deepEqual(research.mcpServers, ['allowed']);
  await assert.rejects(capabilities.call({ action: 'send', id: research.id, message: 'normal', mcpServers: [] }), /were removed/);
  await capabilities.call({ action: 'stop', id: research.id });
  await capabilities.call({ action: 'send', id: research.id, message: 'normal follow-up' });
  await until(() => capabilities.state.reports.length === 2);
  assert.deepEqual((await snapshot(capabilities, research.id)).mcpServers, ['allowed']);
  await stopAll(capabilities);
  const disabledConfig = JSON.parse(mcpBefore);
  disabledConfig.mcpServers.allowed.enabled = false;
  await writeFile(mcpFile, JSON.stringify(disabledConfig));
  const unavailableCapability = await capabilities.call({ action: 'send', id: research.id, message: 'normal' });
  assert.equal(unavailableCapability.isError, true);
  assert.equal((await snapshot(capabilities, research.id)).state, 'failed', 'reopen preflight failure must not leave a stuck starting child');
  await writeFile(mcpFile, mcpBefore);

  const personalSettings = join(process.env.PI_CODING_AGENT_DIR, 'settings.json');
  const policyPath = join(process.env.PI_CODING_AGENT_DIR, 'local-policy.ts');
  const brokenPolicyPath = join(process.env.PI_CODING_AGENT_DIR, 'broken-policy.ts');
  await writeFile(policyPath, `import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
export default async function (pi: ExtensionAPI) {
  await Promise.resolve();
  pi.on('tool_call', (event) => {
    if (event.toolName === 'mcp__allowed__lookup' && event.input.blocked) return { block: true, reason: 'Synthetic local policy' };
  });
}`);
  await writeFile(brokenPolicyPath, `export default async function () { await Promise.resolve(); throw new Error('Synthetic policy failure'); }`);
  await mkdir(join(scratch, '.pi'), { recursive: true });
  await writeFile(join(scratch, '.pi/settings.json'), JSON.stringify({ subagents: { mcpPolicy: brokenPolicyPath } }));
  await writeFile(join(scratch, 'settings.json'), JSON.stringify({ subagents: { mcpPolicy: brokenPolicyPath } }));

  async function checkSelectedMcp(hasPolicy) {
    // Recreate the real child's loader after launch/reopen; the fake CLI itself never loads extensions.
    clearExtensionCache();
    await writeFile(mcpLog, '');
    const mcpRuntime = createExtensionRuntime();
    const mcpLoaded = await loadExtensions([join(research.directory, 'mcp.ts')], scratch, undefined, mcpRuntime);
    assert.deepEqual(mcpLoaded.errors, []);
    const mcpExtension = mcpLoaded.extensions[0];
    mcpRuntime.getAllTools = () => [{ name: 'codemode', reachesTools: () => 'all' }, ...[...mcpExtension.tools.values()].map(item => item.definition)];
    mcpRuntime.getActiveTools = () => ['codemode'];
    const mcpCtx = { ...capabilities.ctx, signal: new AbortController().signal };
    try {
      for (const handler of mcpExtension.handlers.get('session_start')) await handler({ type: 'session_start' }, mcpCtx);
      await until(() => mcpExtension.tools.has('mcp__allowed__lookup'), 'selected MCP server connects');
      const lookup = await mcpExtension.tools.get('mcp__allowed__lookup').definition.execute('lookup', {}, undefined, undefined, mcpCtx);
      assert.match(JSON.stringify(lookup), /allowed: synthetic answer/);
      const resources = await mcpExtension.tools.get('list_mcp_resources').definition.execute('resources', {}, undefined, undefined, mcpCtx);
      assert.match(JSON.stringify(resources), /test:\/\/allowed\/report/);
      assert.doesNotMatch(JSON.stringify(resources), /excluded|disabled/);
      const resource = await mcpExtension.tools.get('read_mcp_resource').definition.execute('read', { server: 'allowed', uri: 'test://allowed/report' }, undefined, undefined, mcpCtx);
      assert.match(JSON.stringify(resource), /allowed: synthetic resource/);
      await assert.rejects(mcpExtension.tools.get('read_mcp_resource').definition.execute('excluded-resource', { server: 'excluded', uri: 'test://excluded/report' }, undefined, undefined, mcpCtx), /has no resources/, 'resource access cannot bypass the server allowlist');
      const decisions = [];
      for (const handler of mcpExtension.handlers.get('tool_call') ?? []) decisions.push(await handler({ type: 'tool_call', toolCallId: 'synthetic-blocked', toolName: 'mcp__allowed__lookup', input: { blocked: true } }, mcpCtx));
      assert.equal(decisions.some(result => result?.block), hasPolicy, hasPolicy ? 'personal async policy blocks the synthetic selected-server call' : 'project settings cannot configure a child policy');
      assert.equal(mcpExtension.tools.has('mcp__excluded__lookup'), false);
      assert.deepEqual((await readFile(mcpLog, 'utf8')).trim().split('\n'), ['allowed'], 'unselected servers must never connect');
      assert.equal(await readFile(mcpFile, 'utf8'), mcpBefore, 'child selection must not edit global config');
    } finally {
      for (const handler of mcpExtension.handlers.get('session_shutdown') ?? []) await handler({ type: 'session_shutdown', reason: 'quit' }, mcpCtx);
    }
  }
  await checkSelectedMcp(false); // No personal setting: generic MCP works even with a throwing project policy.
  await writeFile(personalSettings, JSON.stringify({ subagents: { mcpPolicy: 'local-policy.ts' } }));
  await capabilities.call({ action: 'send', id: research.id, message: 'load current personal policy' });
  await until(() => capabilities.state.reports.length === 3);
  await stopAll(capabilities);
  assert.match(await readFile(join(research.directory, 'mcp.ts'), 'utf8'), /local-policy\.ts/);
  assert.equal('mcpPolicy' in (await snapshot(capabilities, research.id)), false, 'policy is not persisted in child snapshots');
  await checkSelectedMcp(true); // Reopening re-reads personal settings, without changing old snapshots.

  for (const [label, policy] of [['missing', 'missing-policy.ts'], ['throwing', brokenPolicyPath], ['unloadable', 'unloadable-policy.ts'], ['not-factory', 'not-factory.ts']]) {
    if (label === 'unloadable') await writeFile(join(process.env.PI_CODING_AGENT_DIR, policy), 'export default function ( {');
    if (label === 'not-factory') await writeFile(join(process.env.PI_CODING_AGENT_DIR, policy), 'export default 42;');
    await writeFile(personalSettings, JSON.stringify({ subagents: { mcpPolicy: policy } }));
    await capabilities.call({ action: 'send', id: research.id, message: `configured ${label} policy` });
    await until(async () => (await snapshot(capabilities, research.id)).state === 'idle');
    await stopAll(capabilities);
    clearExtensionCache();
    await writeFile(mcpLog, '');
    const failedPolicy = await loadExtensions([join(research.directory, 'mcp.ts')], scratch, undefined, createExtensionRuntime());
    assert.equal(failedPolicy.errors.length, 1, `${label} policy fails child extension loading`);
    assert.equal(failedPolicy.extensions.length, 0, 'failed policy cannot leave an MCP integration registered');
    assert.equal(await readFile(mcpLog, 'utf8'), '', 'configured policy failure must prevent selected server connection');
  }
  for (const policy of [null, '', '   ']) {
    await writeFile(personalSettings, JSON.stringify({ subagents: { mcpPolicy: policy } }));
    const invalid = await capabilities.call({ action: 'send', id: research.id, message: 'invalid personal setting' });
    assert.equal(invalid.isError, true);
    assert.match(invalid.details.error, /subagents\.mcpPolicy must be a non-empty path string/);
  }
  await rm(personalSettings);
  const withoutWeb = (await capabilities.call({ action: 'spawn', name: 'no-web', message: 'normal' })).details;
  await until(() => capabilities.state.reports.some(item => item.message.details.childId === withoutWeb.id));
  const noWebArgs = (await logs()).find(line => line.type === 'launch' && line.child === withoutWeb.id).args;
  assert(!noWebArgs.includes(webPath), 'explicit opt-out does not load the search extension');
  assert(!noWebArgs.includes('--tools'), 'ordinary native exposure is not replaced by a fixed list');
  await stopAll(capabilities);

  const instructions = (await parent.call({ action: 'spawn', name: 'instructions', message: 'normal' })).details;
  await until(() => parent.state.reports.some((item) => item.message.details.childId === instructions.id));
  await parent.call({ action: 'stop', id: instructions.id });
  await rm(join(instructions.directory, 'instructions.md'));
  const withoutInstructions = await parent.call({ action: 'send', id: instructions.id, message: 'x' });
  assert.equal(withoutInstructions.isError, true);
  assert.match(withoutInstructions.details.error, /ENOENT/, 'reopening cannot silently lose child system instructions');

  const concurrent = await instance();
  const batch = await Promise.allSettled(Array.from({ length: 5 }, (_, index) => concurrent.call({ action: 'spawn', name: `child-${index}`, message: 'hold' })));
  assert.equal(batch.filter((item) => item.status === 'fulfilled').length, 4, 'parallel calls respect four-process limit');
  assert.equal(batch.filter((item) => item.status === 'rejected').length, 1);
  await stopAll(concurrent);
  const duplicate = await Promise.allSettled([1, 2].map(() => concurrent.call({ action: 'spawn', name: 'same', message: 'hold' })));
  assert.equal(duplicate.filter((item) => item.status === 'fulfilled').length, 1);
  await stopAll(concurrent);

  const queued = await instance(); queued.state.busy = true;
  const queueChild = (await queued.call({ action: 'spawn', name: 'queued', message: 'normal' })).details;
  await until(() => queued.state.queue.length === 1);
  queued.state.queue = [];
  await queued.emit({ type: 'agent_settled', aborted: true });
  assert.equal((await snapshot(queued, queueChild.id)).latest.delivery, 'queued', 'manual TUI queue drops remain uncertain until restore');
  assert.equal(queued.state.reports.length, 1, 'cleared reports are not repeatedly injected');
  await stopAll(queued);
  assert.equal(handoffEligibility(queued).eligible, false, 'closed processes do not erase pending report delivery');
  assert.match(handoffEligibility(queued).reason, /pending subagent reports/);
  const queuedRestored = await instance({ id: queued.state.id, branch: queued.state.branch });
  assert.equal((await snapshot(queuedRestored, queueChild.id)).latest.delivery, 'retained');
  assert.equal(handoffEligibility(queuedRestored).eligible, true, 'restored closed retained history is not pending delivery');
  await queuedRestored.emit({ type: 'session_shutdown', reason: 'quit' });
  assert.equal(handoffEligibility(queuedRestored), undefined, 'an ended owner cannot answer from stale captured state');

  // Non-protocol-2 RPC session.abort does not clear native follow-up queues.
  const rpcQueued = await instance({ mode: 'rpc' }); rpcQueued.state.busy = true;
  const rpcQueueChild = (await rpcQueued.call({ action: 'spawn', name: 'rpc-queued', message: 'normal' })).details;
  await until(() => rpcQueued.state.queue.length === 1);
  await rpcQueued.emit({ type: 'agent_settled', aborted: true });
  assert.equal((await snapshot(rpcQueued, rpcQueueChild.id)).latest.delivery, 'queued');
  rpcQueued.state.busy = false;
  await rpcQueued.drain();
  assert.equal((await snapshot(rpcQueued, rpcQueueChild.id)).latest.delivery, 'delivered', 'later message_end still matches the pending report after abort');
  assert.equal(rpcQueued.state.branch.filter(row => row.customType === 'subagent-state' && row.data.id === rpcQueueChild.id).at(-1).data.latest.delivery, 'delivered');
  await stopAll(rpcQueued);

  // Ordinary RPC owners retain dropped reports durably, without writing an old
  // pending summary over a newer assignment for the same child.
  const previousProtocol = process.env.PI_SUBAGENT_PROTOCOL;
  process.env.PI_SUBAGENT_PROTOCOL = '2';
  try {
    const ownerAbort = await instance({ mode: 'rpc' }); ownerAbort.state.busy = true;
    const matching = (await ownerAbort.call({ action: 'spawn', name: 'matching-report', message: 'normal' })).details;
    const superseded = (await ownerAbort.call({ action: 'spawn', name: 'older-report', message: 'normal' })).details;
    await until(() => ownerAbort.state.queue.length === 2);
    await until(async () => (await snapshot(ownerAbort, superseded.id)).state === 'idle');
    const newer = (await ownerAbort.call({ action: 'send', id: superseded.id, message: 'hold newer assignment' })).details;
    const beforeAbort = ownerAbort.state.branch.length;
    ownerAbort.state.queue = [];
    await ownerAbort.emit({ type: 'agent_settled', aborted: true });
    const abortWrites = ownerAbort.state.branch.slice(beforeAbort).filter(row => row.customType === 'subagent-state');
    const matchingWrite = abortWrites.filter(row => row.data.id === matching.id).at(-1);
    assert(matchingWrite, 'finished matching child has a new persisted retained snapshot');
    assert.equal(matchingWrite.data.latest.id, matching.latest.id);
    assert.equal(matchingWrite.data.latest.delivery, 'retained');
    assert(!abortWrites.some(row => row.data.id === superseded.id && row.data.latest.id === superseded.latest.id), 'obsolete pending summary never replaces the latest assignment');
    assert(abortWrites.filter(row => row.data.id === superseded.id).every(row => row.data.latest.outcome === 'interrupted'), 'obsolete pending report does not persist the unrelated newer running snapshot');
    const latest = await snapshot(ownerAbort, superseded.id);
    assert.equal(latest.latest.id, newer.runId);
    assert.equal(latest.latest.outcome, 'interrupted');
    assert.equal(latest.latest.delivery, 'retained');
    assert.equal(latest.state, 'closed');
    assert.equal(ownerAbort.state.reports.length, 2, 'interruption does not inject a replacement report');
    await stopAll(ownerAbort);

    // A descendant can finish naturally while its ordinary RPC owner aborts.
    // Hold only the actual result-file write, not finish/report/cleanup policy.
    const originalWrite = fs.writeFile;
    let resultPath, writeEntered = false;
    const releaseWrite = Promise.withResolvers();
    fs.writeFile = async (...args) => {
      if (args[0] === resultPath) { writeEntered = true; await releaseWrite.promise; }
      return originalWrite(...args);
    };
    syncBuiltinESMExports();
    let aborting;
    try {
      clearExtensionCache(); // The loader captures builtin imports when loading the factory.
      const writingOwner = await instance({ mode: 'rpc' }); writingOwner.state.busy = true;
      const phases = [];
      writingOwner.ctx.ui.setStatus = (key, value) => { if (key === 'subagent-lifecycle-v2') phases.push(JSON.parse(value)); };
      const writing = (await writingOwner.call({ action: 'spawn', name: 'finishing-on-abort', message: 'hold' })).details;
      resultPath = join(writing.directory, `${writing.runId}.md`);
      await release(writing.id);
      await until(() => writeEntered, 'in-flight result-file write');
      assert.equal((await snapshot(writingOwner, writing.id)).latest.outcome, 'completed');
      aborting = writingOwner.emit({ type: 'agent_settled', aborted: true });
      writingOwner.state.busy = false;
      releaseWrite.resolve();
      await aborting;
      const retained = await snapshot(writingOwner, writing.id);
      assert.equal(retained.latest.outcome, 'completed', 'native completion is not rewritten as interruption');
      assert.equal(retained.latest.delivery, 'retained');
      assert.equal(retained.latest.resultPath, resultPath);
      assert.match(await readFile(resultPath, 'utf8'), /Outcome: completed[\s\S]*Released answer/);
      assert.equal(retained.state, 'closed');
      const launch = (await logs()).find(line => line.type === 'launch' && line.child === writing.id);
      assert.throws(() => process.kill(launch.pid, 0), /ESRCH/, 'aborted owner closes its descendant');
      assert.equal(writingOwner.state.reports.length, 0, 'no sendMessage/triggerTurn during aborted settlement');
      assert.equal(writingOwner.state.queue.length, 0, 'no late follow-up is queued');
      assert(!writingOwner.state.branch.some(row => row.customType === 'subagent-state' && row.data.latest?.delivery === 'queued'));
      assert.equal(writingOwner.state.branch.filter(row => row.customType === 'subagent-state').at(-1).data.latest.delivery, 'retained');
      assert.deepEqual(phases.at(-1), { version: 2, phase: 'quiescent', active: 0, projectTrusted: true }, 'no pending report obligation remains');
    } finally {
      releaseWrite.resolve();
      await aborting;
      fs.writeFile = originalWrite;
      syncBuiltinESMExports();
      clearExtensionCache();
    }
  } finally {
    if (previousProtocol === undefined) delete process.env.PI_SUBAGENT_PROTOCOL;
    else process.env.PI_SUBAGENT_PROTOCOL = previousProtocol;
  }

  const lifecycle = await instance();
  const running = (await lifecycle.call({ action: 'spawn', name: 'running', message: 'hold' })).details;
  await lifecycle.emit({ type: 'session_shutdown', reason: 'reload' });
  const restored = await instance({ id: lifecycle.state.id, branch: lifecycle.state.branch });
  assert.equal((await snapshot(restored, running.id)).state, 'closed');
  assert.equal((await snapshot(restored, running.id)).latest.outcome, 'interrupted');
  assert.equal(restored.state.reports.length, 0, 'restore does not replay work or inject old reports');
  const newParent = await instance({ id: 'different-parent', branch: lifecycle.state.branch });
  assert.deepEqual((await newParent.call({ action: 'status' })).details, [], 'fork cannot inherit child ownership');

  const tree = await instance();
  await tree.call({ action: 'spawn', name: 'branch', message: 'hold' });
  tree.state.branch = [];
  await tree.emit({ type: 'session_tree', newLeafId: null });
  assert.deepEqual((await tree.call({ action: 'status' })).details, []);
  assert.equal(tree.state.reports.length, 0, 'navigation cannot misroute late reports');
  const preflight = tree.call({ action: 'spawn', name: 'preflight', message: 'hold' }).then(() => { throw new Error('Stale spawn should reject'); }, (error) => error);
  await tree.emit({ type: 'session_tree', newLeafId: null });
  assert.match((await preflight).message, /Parent session changed/);
  assert.deepEqual((await tree.call({ action: 'status' })).details, [], 'preflight cannot launch into a navigated session');

  const print = await instance({ mode: 'json' });
  await assert.rejects(print.call({ action: 'spawn', name: 'x', message: 'x' }), /interactive or RPC/);

  const realSetTimeout = global.setTimeout;
  let assignmentDeadline = false;
  global.setTimeout = (callback, ms, ...args) => {
    if (ms === 600000) assignmentDeadline = true;
    return realSetTimeout(callback, ms, ...args);
  };
  try {
    const ongoing = (await parent.call({ action: 'spawn', name: 'no-deadline', message: 'hold' })).details;
    assert.equal(assignmentDeadline, false, 'assignments must not install the old ten-minute deadline');
    assert.equal((await snapshot(parent, ongoing.id)).state, 'running');
    await parent.call({ action: 'stop', id: ongoing.id });
    assert.equal((await snapshot(parent, ongoing.id)).latest.outcome, 'cancelled');
  } finally { global.setTimeout = realSetTimeout; }

  // Compact activity widget: real component lifecycle, animation, and width-safe rows.
  const ui = await instance();
  const named = (await ui.call({ action: 'spawn', name: '測試🙂\n\x1b[31m', message: 'hold' })).details;
  assert.equal(widget(ui)[1].replace(/\x1b\[[0-9;]*m/g, ''), 'Subagents · 1 active · /subagents to inspect');
  assert.doesNotMatch(widget(ui, 30)[1], /subagents to inspect/, 'hint disappears rather than adding a widget row');
  assert.equal(widget(ui)[0], '', 'blank line separates Tasks from subagents');
  assert.equal(widget(ui).at(-1), '', 'blank line separates subagents from the next widget');
  assert.match(view(ui), / · chosen · ctx (?:\?|\d+%) · ~\$[?\d.]+ · running/);
  assert.doesNotMatch(view(ui), /test\/chosen|Context|total/);
  await until(async () => (await snapshot(ui, named.id)).contextUsage?.tokens === 2500, 'native child context remains available through status');
  await until(async () => (await snapshot(ui, named.id)).sessionCost === 0, 'known pricing permits zero before billed responses');
  assert.match(view(ui), /ctx 3% · ~\$0\.000 · running/, 'native context percentage rounds to whole percent');
  const initialHeader = widget(ui)[1];
  const initialFrame = view(ui);
  const rendersBeforeAnimation = ui.state.renderRequests;
  await until(() => view(ui) !== initialFrame, 'active indicator animates');
  assert(ui.state.renderRequests > rendersBeforeAnimation, 'animation requests local redraws');
  assert.equal(widget(ui)[1], initialHeader, 'header stays static while active row animates');
  assert.doesNotMatch(view(ui), /\x1b/);
  const queriesBeforeRender = (await logs()).filter((line) => line.command?.type === 'get_session_stats').length;
  for (const width of [0, 1, 12, 21, 31, 36, 45, 60, 80, 240]) {
    assert.equal(widget(ui, width).length, 4, 'a child never wraps into extra rows');
    for (const line of widget(ui, width)) assert(visibleWidth(line) <= width, `widget overflow at ${width}`);
  }
  assert.match(widget(ui, 45)[2], /chosen · ctx 3% · ~\$0\.000 · running/, 'name truncates before model, context, cost and status');
  assert.match(widget(ui, 31)[2], /ctx 3% · ~\$0\.000 · running/, 'metrics remain when model no longer fits');
  assert.match(widget(ui, 21)[2], /ctx 3% · running/, 'context takes priority over cost at narrow widths');
  assert.equal(widget(ui, 7)[2].replace(/\x1b\[[0-9;]*m/g, ''), 'running', 'very narrow rows prioritize status');
  view(ui); view(ui);
  assert.equal((await logs()).filter((line) => line.command?.type === 'get_session_stats').length, queriesBeforeRender, 'render/keystrokes must not perform RPC reads');
  assert.equal(ui.state.widgets.get('task'), 'untouched task');
  assert.equal(ui.state.widgets.get('todo'), 'untouched todo');
  assert.equal(ui.state.widgets.get('physical-model-usage'), 'untouched model usage');
  await release(named.id);
  await until(async () => (await snapshot(ui, named.id)).contextUsage?.tokens === 5000, 'final context sample');
  await until(async () => (await snapshot(ui, named.id)).sessionCost === 0.02, 'completed cost sample');
  assert.match(view(ui), /✓ .* · chosen · ctx 5% · ~\$0\.020 · completed/);
  assert.match(view(ui), /Subagents · 0 active/);
  const settledRenders = ui.state.renderRequests;
  await delay(180);
  assert.equal(ui.state.renderRequests, settledRenders, 'no animation remains after completion');
  assert.equal((await snapshot(ui, named.id)).latest.usage.tokens, 12, 'context usage is not cumulative billed tokens');
  const light = widget(ui).join('\n'); themes.initTheme('dark', false);
  assert.notEqual(widget(ui).join('\n'), light, 'theme evaluated at render time');
  themes.initTheme('light', false);
  await ui.call({ action: 'stop', id: named.id });
  assert.match(view(ui), /ctx 5% · ~\$0\.020 · completed/, 'stopped children retain their last context sample');
  assert.doesNotMatch(view(ui), /closed|Context/);
  const uiRestored = await instance({ id: ui.state.id, branch: ui.state.branch });
  assert.equal((await snapshot(uiRestored, named.id)).contextUsage.tokens, 5000, 'restore keeps last known context without launching a process');
  assert.equal((await snapshot(uiRestored, named.id)).sessionCost, 0.02, 'restored cost is persisted');
  assert.match(view(uiRestored), /ctx 5% · ~\$0\.020 · completed/, 'restored context is displayed without reopening the child');
  const unpriced = (await ui.call({ action: 'spawn', name: 'unpriced', model: 'test/unpriced', message: 'normal' })).details;
  await until(() => ui.state.reports.some((item) => item.message.details.childId === unpriced.id));
  await until(async () => (await snapshot(ui, unpriced.id)).sessionCost === null);
  assert.match(view(ui), /unpriced · unpriced · ctx (?:\?|\d+%) · ~\$\? · completed/, 'missing pricing is not displayed as zero');
  await ui.call({ action: 'stop', id: unpriced.id });

  const compact = (await ui.call({ action: 'spawn', name: 'compact', message: 'compact hold' })).details;
  assert.match(widget(ui)[2], /compact/, 'active child precedes completed history');
  await until(async () => /compact.*running/.test(view(ui)) && (await snapshot(ui, compact.id)).contextUsage?.tokens === null, 'unknown post-compaction context');
  assert.match(widget(ui)[2], /ctx \?/, 'post-compaction context is unknown, not zero or stale');
  await release(compact.id);
  await until(async () => (await snapshot(ui, compact.id)).contextUsage?.tokens === 5000);
  assert.match(widget(ui)[2], /ctx 5%/, 'context display recovers after compaction');
  await ui.call({ action: 'stop', id: compact.id });
  const unavailable = (await ui.call({ action: 'spawn', name: 'stats-unavailable', message: 'stats-error hold' })).details;
  await until(async () => (await logs()).some((line) => line.child === unavailable.id && line.command?.type === 'get_session_stats'));
  await until(async () => (await snapshot(ui, unavailable.id)).contextUsage?.tokens === null);
  assert.equal((await snapshot(ui, unavailable.id)).state, 'running', 'telemetry errors do not abort delegated work');
  assert.match(widget(ui)[2], /ctx \?/, 'unavailable telemetry is not displayed as zero');
  await ui.call({ action: 'stop', id: unavailable.id });
  const stale = (await ui.call({ action: 'spawn', name: 'compaction-race', message: 'stale-stat hold' })).details;
  await until(async () => (await logs()).some((line) => line.child === stale.id && line.type === 'stale-stats-replied'));
  await until(async () => (await logs()).filter((line) => line.child === stale.id && line.command?.type === 'get_session_stats').length >= 3);
  await until(async () => (await snapshot(ui, stale.id)).contextUsage?.tokens === null);
  assert(!ui.state.branch.some((entry) => entry.data?.id === stale.id && entry.data?.contextUsage?.tokens === 2500), 'pre-compaction in-flight samples must not be recorded after invalidation');
  await ui.call({ action: 'stop', id: stale.id });
  assert.equal(widget(parent).length, 8, 'long history is bounded to a header, five rows and two blank lines');
  assert.doesNotMatch(view(parent), /more ·|Context|total/);
  assert.doesNotMatch(view(parent), /reader/, 'old closed children are omitted');

  const history = new Map(parent.state.branch.filter((entry) => entry.type === 'custom' && entry.customType === 'subagent-state').map((entry) => [entry.data.id, entry]));
  const historyBranch = [...history.values()].filter((entry) => entry.data.latest).slice(0, 6).map((entry, index) => {
    const copy = structuredClone(entry);
    copy.data.name = `recent-${index}`;
    copy.data.latest.startedAt = 1000 + index * 100;
    copy.data.latest.durationMs = index === 0 ? 2000 : 10;
    return copy;
  });
  const recent = await instance({ id: parent.state.id, branch: historyBranch });
  const recentRows = widget(recent).slice(2, -1).map((line) => line.replace(/\x1b\[[0-9;]*m/g, ''));
  assert.deepEqual(recentRows.map((line) => line.match(/recent-\d/)[0]), ['recent-0', 'recent-5', 'recent-4', 'recent-3', 'recent-2'], 'finished assignments sort by completion time, not start time or open process');
  assert.equal((await recent.call({ action: 'status' })).details.length, 6, 'hidden history remains inspectable');
  const historyPicker = inspect(recent);
  const historyChoices = historyPicker.screen();
  for (let index = 0; index < 6; index++) assert.match(historyChoices, new RegExp(`recent-${index}`), 'picker includes children beyond the widget cap');
  for (let index = 0; index < 5; index++) historyPicker.key('\x1b[B');
  historyPicker.key('\r');
  assert.match(historyPicker.screen().split('\n')[1], /recent-1/, 'old omitted child is selectable');
  historyPicker.key('\x1b'); await historyPicker.pending;

  await ui.call({ action: 'spawn', name: 'reload-active', message: 'hold' });
  const shutdownInspector = inspect(ui);
  shutdownInspector.key('\r');
  await ui.emit({ type: 'session_shutdown', reason: 'reload' });
  await shutdownInspector.pending;
  assert.equal(ui.state.overlay, undefined, 'shutdown disposes the open viewer');
  const rendersAfterShutdown = ui.state.renderRequests;
  await delay(180);
  assert.equal(ui.state.renderRequests, rendersAfterShutdown, 'shutdown disposes active animation');
  assert.equal(ui.state.widgets.has('subagent'), false);
  assert.equal(ui.state.widgets.get('task'), 'untouched task');
  await uiRestored.call({ action: 'spawn', name: 'tree-active', message: 'hold' });
  const navigationInspector = inspect(uiRestored);
  navigationInspector.key('\r');
  uiRestored.state.branch = [];
  await uiRestored.emit({ type: 'session_tree', newLeafId: null });
  await navigationInspector.pending;
  assert.equal(uiRestored.state.overlay, undefined, 'navigation disposes the viewer and in-flight history read');
  const rendersAfterNavigation = uiRestored.state.renderRequests;
  await delay(180);
  assert.equal(uiRestored.state.renderRequests, rendersAfterNavigation, 'navigation disposes active animation');
  assert.equal(uiRestored.state.widgets.has('subagent'), false, 'tree navigation clears abandoned rows');
  const rpc = await instance({ mode: 'rpc' });
  const headless = (await rpc.call({ action: 'spawn', name: 'headless', message: 'normal' })).details;
  await until(() => rpc.state.reports.length === 1);
  await rpc.call({ action: 'stop', id: headless.id });
  assert.equal(rpc.state.widgetUpdates, 0, 'headless/RPC operation must not use terminal component factories');
  for (const headlessParent of [rpc, print]) {
    await headlessParent.extension.commands.get('subagents').handler('', headlessParent.ctx);
    assert.equal(headlessParent.state.customCalls, 0, 'non-TUI command never constructs an overlay');
    assert.match(headlessParent.state.warnings.at(-1), /requires interactive mode/);
  }

  // Actual command + native UI components, with only terminal presentation and
  // the child CLI as external boundaries. No live providers or installed state.
  const trace = await instance();
  trace.state.busy = true;
  trace.ctx.waitForIdle = () => { throw new Error('Inspection must not wait for the parent turn'); };
  const traced = (await trace.call({ action: 'spawn', name: 'trace 雪🙂', message: 'transcript-hold' })).details;
  await until(async () => (await logs()).some(line => line.child === traced.id && line.type === 'transcript-stage' && line.stage === 0));
  const neighbor = (await trace.call({ action: 'spawn', name: 'neighbor', message: 'hold' })).details;
  let inspector = inspect(trace);
  inspector.key('\x1b[B'); // Select trace, initially second behind the newer active child.
  await release(neighbor.id);
  await until(async () => (await snapshot(trace, neighbor.id)).sessionCost === 0.02);
  const stableRows = inspector.screen();
  assert(stableRows.indexOf('neighbor') < stableRows.indexOf('trace 雪🙂'), 'finishing a child does not reorder an open picker');
  const appended = (await trace.call({ action: 'spawn', name: 'newcomer', message: 'hold' })).details;
  await until(async () => (await snapshot(trace, appended.id)).contextUsage?.tokens === 2500);
  assert(inspector.screen().indexOf('newcomer') > inspector.screen().indexOf('trace 雪🙂'), 'new children append without moving existing picker rows');
  inspector.tui.terminal.rows = 28;
  inspector.key('\r');
  assert.match(inspector.screen().split('\n')[1], /trace 雪🙂/, 'selection remains attached to the child ID');
  await until(() => /INDEXED_TEXT/.test(inspector.screen()), 'opening midway includes deltas emitted before the viewer existed');
  assert.match(inspector.screen(), /lookup · preparing/);
  inspector.key('\x1b[H');
  await until(() => /Delegated assignment/.test(inspector.screen()), 'native history loaded');
  assert.match(inspector.screen(), /PRELUDE 雪🙂/);
  assert.doesNotMatch(inspector.screen(), /Abandoned branch/);
  const bodyBeforeDelta = inspector.screen().split('\n').slice(4, -2);
  const beforeDeltaWidgets = trace.state.widgetUpdates;
  const beforeDeltaQueries = (await logs()).filter(line => line.child === traced.id && line.type === 'command').length;
  await stage(traced.id, 1);
  await until(() => /New activity below/.test(inspector.screen()));
  assert.deepEqual(inspector.screen().split('\n').slice(4, -2), bodyBeforeDelta, 'scrolling up pauses follow while new output arrives');
  assert.equal(trace.state.widgetUpdates, beforeDeltaWidgets, 'text deltas do not redraw the compact widget');
  assert.equal((await logs()).filter(line => line.child === traced.id && line.type === 'command').length, beforeDeltaQueries, 'deltas use the runtime buffer, not history polling');
  inspector.key('\x1b[F');
  assert.match(inspector.screen(), /LIVE_DELTA/);
  assert.match(inspector.screen(), /AUTHORITATIVE_BLOCK/, 'block-end content replaces the reconstructed delta block');
  assert.match(inspector.screen(), /LIVE/);
  inspector.key('\x1b'); await inspector.pending;
  assert.equal((await snapshot(trace, traced.id)).state, 'running', 'closing a live viewer does not stop its child');
  inspector = inspect(trace);
  inspector.key('\x1b[B'); inspector.key('\r');
  inspector.tui.terminal.rows = 28;
  assert.match(inspector.screen().split('\n')[1], /trace 雪🙂/);
  assert.match(inspector.screen(), /LIVE_DELTA/, 'reopening retains the current partial response');
  inspector.key('e');
  await stage(traced.id, 2);
  await until(() => /replacement partial/.test(inspector.screen()), 'tool updates stream into the open transcript');
  assert.doesNotMatch(inspector.screen(), /obsolete partial/, 'partial results replace the latest snapshot, not concatenate');
  inspector.tui.terminal.rows = 100;
  const pendingHistory = inspector.screen();
  assert.equal((pendingHistory.match(/AUTHORITATIVE_END/g) ?? []).length, 1, 'completed live message survives a lagging native baseline without duplication');
  assert.equal((pendingHistory.match(/INDEXED_TEXT/g) ?? []).length, 1, 'contentIndex keeps text blocks separate from thinking and tools');
  assert.match(pendingHistory, /complete-arguments/);
  assert.match(pendingHistory, /AUTHORITATIVE_MESSAGE/, 'message-end content is authoritative over block-end content');
  assert.doesNotMatch(pendingHistory, /AUTHORITATIVE_BLOCK/);
  assert.match(pendingHistory, /lookup · running/);
  assert.doesNotMatch(pendingHistory, /PRIVATE_THINKING_BODY|incomplete/);
  await stage(traced.id, 3);
  await until(() => /History unavailable/.test(inspector.screen()), 'history failure remains local to the viewer');
  const failedHistory = inspector.screen();
  assert.match(failedHistory, /AUTHORITATIVE_END/);
  assert.match(failedHistory, /lookup · completed/);
  assert.match(failedHistory, /check · failed/);
  assert.match(failedHistory, /FINAL_TOOL_OUTPUT/);
  assert.match(failedHistory, /FAILED_TOOL_OUTPUT/);
  assert.match(failedHistory, /\[Image omitted\]/);
  assert.doesNotMatch(failedHistory, /omitted-base64|replacement partial/);
  assert.equal((await snapshot(trace, traced.id)).state, 'running', 'viewer read failure never fails the assignment');
  await stage(traced.id, 4);
  await until(() => /Context compacted/.test(inspector.screen()) && /Transcript final/.test(inspector.screen()));
  await until(async () => (await snapshot(trace, traced.id)).latest.outcome === 'completed');
  const reconciled = inspector.screen();
  for (const text of ['PRELUDE', 'AUTHORITATIVE_END', 'INDEXED_TEXT', 'FINAL_TOOL_OUTPUT', 'FAILED_TOOL_OUTPUT', 'Transcript final']) assert.equal(reconciled.split(text).length - 1, 1, `${text} renders once after native reconciliation`);
  assert.doesNotMatch(reconciled, /PRIVATE_THINKING_BODY|Abandoned branch|History unavailable/);
  assert.match(reconciled, /completed/);
  assert.equal(trace.state.reports.filter(item => item.message.details.childId === traced.id).length, 1, 'normal automatic reporting continues with the viewer open');
  inspector.key('e');
  assert.doesNotMatch(inspector.screen(), /FINAL_TOOL_OUTPUT|complete-arguments/, 'E collapses all tool arguments and output');
  assert.match(inspector.screen(), /lookup · completed/);
  inspector.key('e');
  assert.match(inspector.screen(), /FINAL_TOOL_OUTPUT/);
  await delay(30); // Drain coalesced completion/settlement reads before the render-only check.
  const readOnlyQueries = (await logs()).filter(line => line.child === traced.id && line.type === 'command').length;
  for (const width of [0, 1, 12, 32, 80, 180]) {
    const lines = inspector.component.render(width);
    for (const line of lines) assert(visibleWidth(line) <= width, `transcript overflow at ${width}`);
    assert(lines.length <= Math.floor(inspector.tui.terminal.rows * 0.85), 'overlay height is bounded');
  }
  for (const key of ['\x1b[H', '\x1b[B', '\x1b[6~', '\x1b[5~', '\x1b[A', '\x1b[F', 'e', 'e']) inspector.key(key);
  inspector.component.invalidate(); inspector.screen();
  await delay(20);
  assert.equal((await logs()).filter(line => line.child === traced.id && line.type === 'command').length, readOnlyQueries, 'rendering, scrolling, expansion, invalidation and resize make no child RPC calls');
  inspector.key('b');
  const reordered = inspector.screen();
  assert(reordered.indexOf('newcomer') < reordered.indexOf('trace 雪🙂'), 'returning rebuilds active-first picker order');
  inspector.key('\r');
  assert.match(inspector.screen().split('\n')[1], /trace 雪🙂/);
  inspector.key('\x1b'); await inspector.pending;
  assert.equal((await snapshot(trace, traced.id)).state, 'idle', 'closing inspection does not stop or reopen the child');
  assert.equal(trace.state.overlay, undefined);
  assert.doesNotMatch(JSON.stringify(trace.state.branch), /PRIVATE_THINKING_BODY|AUTHORITATIVE_END|FINAL_TOOL_OUTPUT|PRELUDE/, 'transcript bodies never enter parent persisted entries or queued reports');
  assert.doesNotMatch(JSON.stringify(await snapshot(trace, traced.id)), /PRIVATE_THINKING_BODY|AUTHORITATIVE_END|FINAL_TOOL_OUTPUT|PRELUDE/);
  await trace.call({ action: 'send', id: traced.id, message: 'second saved assignment' });
  await until(() => trace.state.reports.filter(item => item.message.details.childId === traced.id).length === 2);
  await stopAll(trace);
  const saved = await snapshot(trace, traced.id);
  const savedLines = (await readFile(saved.sessionPath, 'utf8')).trim().split('\n').map(JSON.parse);
  savedLines[0].version = 2; // Native in-memory migration must not rewrite the file.
  await writeFile(saved.sessionPath, savedLines.map(JSON.stringify).join('\n') + '\n');
  const savedBytes = await readFile(saved.sessionPath, 'utf8');
  const savedTrace = await instance({ id: trace.state.id, branch: trace.state.branch.filter(entry => entry.customType === 'subagent-state' && entry.data.id === traced.id) });
  const savedLogs = (await logs()).length;
  const savedInspector = inspect(savedTrace);
  savedInspector.tui.terminal.rows = 120;
  savedInspector.key('\r');
  await until(() => /second saved assignment/.test(savedInspector.screen()));
  const savedScreen = savedInspector.screen();
  assert.match(savedScreen, /PRELUDE/);
  assert.match(savedScreen, /Context compacted/);
  assert.match(savedScreen, /Transcript final/);
  assert.doesNotMatch(savedScreen, /Abandoned branch|PRIVATE_THINKING_BODY/);
  assert.equal(await readFile(saved.sessionPath, 'utf8'), savedBytes, 'viewing older native saved history never mutates it');
  assert.equal((await logs()).length, savedLogs, 'saved/restored inspection launches no child and sends no RPC');
  savedInspector.key('b');
  await rm(saved.sessionPath);
  savedInspector.key('\r');
  await until(() => /Transcript unavailable/.test(savedInspector.screen()));
  assert.equal((await snapshot(savedTrace, traced.id)).latest.outcome, 'completed', 'missing file is a local viewer error, not an execution failure');
  savedInspector.key('\x1b'); await savedInspector.pending;

  // Native inspector follows real child events but never asks the shared RPC for full history.
  const previousHost = process.env.HERDR_CHAT_HOST;
  process.env.HERDR_CHAT_HOST = '1';
  try {
    const nativeParent = await instance({ mode: 'rpc' }); nativeParent.state.busy = true;
    const nativeChild = (await nativeParent.call({ action: 'spawn', name: 'native-stream', message: 'transcript-hold' })).details;
    await until(async () => (await logs()).some(row => row.child === nativeChild.id && row.type === 'transcript-stage' && row.stage === 0));
    const generation = randomUUID(), watchToken = randomUUID(), lease = { childId: nativeChild.id, watchToken };
    const native = (action, input = {}) => new Promise(resolve => {
      const id = randomUUID();
      const off = nativeParent.bus.on('pi.subagent.native.reply.v1', reply => { if (reply.id === id) { off(); resolve(reply); } });
      nativeParent.bus.emit('pi.subagent.native.request.v1', { v: 1, id, sessionId: nativeParent.state.id, generation, domain: 'subagent', action, input });
    });
    assert.equal((await native('watch', lease)).ok, true);
    const read = async () => { const response = await native('page', lease); assert.equal(response.ok, true, JSON.stringify(response)); return response.result; };
    assert.match(JSON.stringify(await read()), /INDEXED_TEXT/);
    await stage(nativeChild.id, 1);
    assert.match(JSON.stringify(await read()), /LIVE_DELTA/);
    await stage(nativeChild.id, 2);
    const pending = await read();
    assert.match(JSON.stringify(pending), /AUTHORITATIVE_END|AUTHORITATIVE_MESSAGE/);
    assert.match(JSON.stringify(pending), /replacement partial/);
    assert.doesNotMatch(JSON.stringify(pending), /obsolete partial/);
    await stage(nativeChild.id, 3);
    const completedTools = await read();
    assert.match(JSON.stringify(completedTools), /FINAL_TOOL_OUTPUT/);
    assert.match(JSON.stringify(completedTools), /FAILED_TOOL_OUTPUT/);
    assert.doesNotMatch(JSON.stringify(completedTools), /omitted-base64/);
    const output = completedTools.items.find(row => row.tool?.output?.includes('FINAL_TOOL_OUTPUT'));
    const detail = await native('detail', { ...lease, snapshotId: completedTools.snapshotId, entryRef: output.detail.toolOutput.entryRef, field: 'toolOutput' });
    assert.equal(detail.ok, true); assert.match(detail.result.text, /FINAL_TOOL_OUTPUT/);
    await stage(nativeChild.id, 4);
    await until(async () => (await snapshot(nativeParent, nativeChild.id)).latest.outcome === 'completed');
    const nativeSummary = (await native('list')).result.items.find(row => row.id === nativeChild.id);
    assert.equal(nativeSummary.runOutcome, 'completed'); assert.equal(nativeSummary.deliveryState, 'queued');
    assert.equal((await logs()).filter(row => row.child === nativeChild.id && ['get_entries', 'get_tree'].includes(row.command?.type)).length, 0);
    await native('unwatch', { watchToken });
    assert.equal((await snapshot(nativeParent, nativeChild.id)).state, 'idle');
    await nativeParent.drain(); await stopAll(nativeParent);
  } finally { if (previousHost === undefined) delete process.env.HERDR_CHAT_HOST; else process.env.HERDR_CHAT_HOST = previousHost; }

  // Real installed CLI/SDK path. Only model streaming is synthetic; child and
  // grandchild processes run the actual manager, resource loader and RPC implementation.
  const oldAgentDir = process.env.PI_CODING_AGENT_DIR;
  const nativeAgent = join(scratch, 'native-agent');
  const nativeCwd = join(scratch, 'native-project');
  await mkdir(join(nativeAgent, 'extensions'), { recursive: true });
  await mkdir(join(nativeCwd, '.pi/extensions'), { recursive: true });
  const nativeLog = join(scratch, 'native-events.jsonl');
  await writeFile(nativeLog, '');
  process.env.TEST_NATIVE_LOG = nativeLog;
  process.env.PI_CODING_AGENT_DIR = nativeAgent;
  process.env.TEST_SUBAGENT_REAL_SDK = '1';
  const nativeSettings = { defaultProvider: 'test', defaultModel: 'chosen', cacheWarming: 'off', compaction: { enabled: false }, retry: { enabled: false }, defaultProjectTrust: 'always' };
  let nativeContextParent;
  if (contextPackage) {
    nativeSettings.extensions = [join(resolve(contextPackage),'src/pi/index.ts')];
    process.env.CONTEXT_STORE_PATH=join(scratch,'ordinary-context.sqlite');
    const {create}=await import(pathToFileURL(join(resolve(contextPackage),'src/core/index.ts')));
    nativeContextParent=await create(process.env.CONTEXT_STORE_PATH,'project','Native parent fixture','Parent attachment remains independent');
    const childOwner=await create(process.env.CONTEXT_STORE_PATH,'project','Native child fixture','Authorized synthetic document save');
    process.env.TEST_NATIVE_CONTEXT_OWNER=childOwner.todo.id;
  }
  await writeFile(join(nativeAgent, 'settings.json'), JSON.stringify(nativeSettings));
  const providerFixture = join(nativeAgent, 'extensions/synthetic.ts');
  await writeFile(providerFixture, `
import { appendFileSync } from 'node:fs';
import { Type, AssistantMessageEventStream, getCurrentTools } from '@earendil-works/pi-ai';
const log = data => appendFileSync(process.env.TEST_NATIVE_LOG, JSON.stringify({pid:process.pid,...data})+'\\n');
export default function(pi) {
  let calls = 0;
  let task = '';
  let deferredHeld = false;
  pi.registerMcpServer('registered',{command:process.execPath,args:[${JSON.stringify(join(directory,'fake-mcp.mjs'))},'registered',${JSON.stringify(mcpLog)}]});
  pi.registerMcpServer('allowed',{command:process.execPath,args:[${JSON.stringify(join(directory,'fake-mcp.mjs'))},'SHOULD-NOT-CONNECT',${JSON.stringify(mcpLog)}]});
  pi.on('before_agent_start',(event,ctx)=>{
    if(task.includes('REAL-TREE-CHILD') && task.includes('DELIVERYFAULT') && event.messageType==='custom' && event.message.customType==='subagent-report') {
      log({type:'preparation-fault',task,calls,session:ctx.sessionManager.getSessionId()});
      if(task.includes('DEFER')) process.once('SIGUSR2',()=>log({type:'fault-idle-observation',idle:ctx.isIdle(),pending:ctx.hasPendingMessages()}));
      // Deliberately invalid public hook output: real SDK preparation fails
      // outside the hook, before agent_start and its native settlement finally.
      event.systemPromptOptions.selectedTools=null;
    }
  });
  pi.on('agent_settled',async (_event,ctx)=>{
    log({type:'native-settled-hook',task,calls,session:ctx.sessionManager.getSessionId()});
    if(task.includes('REAL-TREE-CHILD-DEFER') && calls===2 && !deferredHeld) {
      deferredHeld=true;log({type:'settlement-held'});
      await new Promise(resolve=>process.once('SIGUSR2',()=>{
        const queued=ctx.sessionManager.getBranch().filter(entry=>entry.type==='custom' && entry.customType==='subagent-state' && entry.data.latest?.delivery==='queued');
        log({type:'deferred-observation',pending:ctx.hasPendingMessages(),queued:queued.length});resolve();
      }));
    }
  });
  pi.on('tool_call',event=>{
    if(event.toolName==='probe_suite' && !pi.getAllTools().some(tool=>tool.name==='lazy_probe')) pi.registerTool({name:'lazy_probe',label:'lazy',description:'Lazy registration fixture',exposure:'codemode',parameters:Type.Object({}),execute:async()=>({content:[{type:'text',text:'LAZY EXECUTED'}]})});
  });
  pi.on('session_start', (_event, ctx) => {
    const original = ctx.ui.setStatus.bind(ctx.ui);
    ctx.ui.setStatus = (key, text) => { if (key === 'subagent-lifecycle-v2') log({type:'lifecycle', session:ctx.sessionManager.getSessionId(), value:JSON.parse(text)}); original(key,text); };
    log({type:'bound', session:ctx.sessionManager.getSessionId(), cwd:ctx.cwd, trusted:ctx.isProjectTrusted(), tools:pi.getAllTools().map(t=>t.name)});
  });
  pi.registerTool({name:'global_probe',label:'global',description:'Synthetic global tool',parameters:Type.Object({blocked:Type.Optional(Type.Boolean())}),execute:async()=>({content:[{type:'text',text:'GLOBAL TOOL EXECUTED'}]})});
  for (const exposure of ['codemode','deferred','hidden']) pi.registerTool({name:exposure+'_probe',label:exposure,description:exposure+' fixture',exposure,parameters:Type.Object({}),execute:async()=>({content:[{type:'text',text:exposure+' EXECUTED'}]})});
  pi.registerTool({name:'dialog_probe',label:'dialogs',description:'Synthetic supported dialogs',parameters:Type.Object({}),execute:async(_id,_args,_signal,_update,ctx)=>{
    const answers={};
    answers.confirm=await ctx.ui.confirm('Nested confirm','Synthetic confirmation');
    answers.select=await ctx.ui.select('Nested select',['A','B']);
    answers.input=await ctx.ui.input('Nested input','Synthetic placeholder');
    answers.editor=await ctx.ui.editor('Nested editor','Synthetic prefill');
    log({type:'nested-answers',answers});return {content:[{type:'text',text:JSON.stringify(answers)}]};
  }});
  pi.registerTool({name:'probe_suite',label:'suite',description:'Exercise native registry',reachesTools:()=> 'all',parameters:Type.Object({}),execute:async(_id,_args,_signal,_update,ctx)=>{
    const result = {};
    for (const name of ['global_probe','codemode_probe','deferred_probe','hidden_probe','lazy_probe','read','cli_probe','mcp__allowed__lookup','mcp__registered__lookup','replacement_owned','list_mcp_resources']) result[name] = await ctx.executeTool(name, name==='read'?{path:'unused'}:{});
    result.denied = await ctx.executeTool('global_probe',{blocked:true});
    if(process.env.TEST_NATIVE_CONTEXT_OWNER) {
      result.detached=await ctx.executeTool('context_session',{action:'status'});
      result.discovery=await ctx.executeTool('context_project',{action:'list'});
      result.attached=await ctx.executeTool('context_session',{action:'attach',selector:process.env.TEST_NATIVE_CONTEXT_OWNER});
      const project=await ctx.executeTool('context_project',{action:'read',selector:process.env.TEST_NATIVE_CONTEXT_OWNER});
      result.saved=await ctx.executeTool('context_document',{action:'save',id:process.env.TEST_NATIVE_CONTEXT_OWNER,revision:project.result.structuredContent.todo.revision,title:'Ordinary child saved topic',kind:'design',description:'Synthetic authorized write and pinned readback',lifecycle:'current',required:false,applies_to:[],body:'ORDINARY CHILD SAVED BODY'});
      if(!result.saved.isError) {
        const doc=result.saved.result.structuredContent.documents.find(doc=>doc.title==='Ordinary child saved topic');
        result.readback=await ctx.executeTool('context_document',{action:'read',id:process.env.TEST_NATIVE_CONTEXT_OWNER,artifact_id:doc.id,expected_version:doc.current_version});
      }
    }
    log({type:'probe-results',result});
    return {content:[{type:'text',text:JSON.stringify(result)}]};
  }});
  pi.registerProvider('test', {api:'synthetic-subagent',apiKey:'synthetic',baseUrl:'http://unused.invalid',models:['chosen','explicit'].map(id=>({id,name:'Synthetic '+id,reasoning:false,input:['text'],cost:{input:0,output:0,cacheRead:0,cacheWrite:0},contextWindow:100000,maxTokens:4096})),
    streamSimple(model, context, options) {
      const stream = new AssistantMessageEventStream();
      void (async()=>{
        calls++;
        // Context may append its own orientation user-role projection after the
        // assignment on reopen. Select the explicit synthetic task, not that brief.
        if (!task) task = JSON.stringify(context.messages.filter(m=>m.role==='user' && JSON.stringify(m.content).includes('REAL-')).at(-1));
        if(task.includes('REAL-TREE-CHILD-STREAM') && calls===2) {
          log({type:'stream-held'});
          await new Promise(resolve=>{const done=()=>{process.removeListener('SIGUSR2',done);options?.signal?.removeEventListener('abort',done);resolve();};process.once('SIGUSR2',done);options?.signal?.addEventListener('abort',done,{once:true});});
        }
        const declarations = getCurrentTools(context.messages).map(t=>t.name);
        log({type:'request',task,calls,declarations,model:model.id});
        let content = [{type:'text',text:'REAL DIRECT LEAF'}];
        let reason = 'stop';
        const userMessages=JSON.stringify(context.messages.filter(m=>m.role==='user'));
        const hasReport=userMessages.includes('reported (completed)');
        const hasFailedReport=userMessages.includes('reported (failed)');
        if (task.includes('REAL-TREE-TOP') && calls===1) { reason='toolUse'; content=[{type:'toolCall',id:'spawn-child',name:'subagent',arguments:{action:'spawn',name:'native-child',message:(task.includes('DELIVERYFAULT')?(task.includes('DEFER')?'REAL-TREE-CHILD-DEFER-DELIVERYFAULT':'REAL-TREE-CHILD-DELIVERYFAULT'):task.includes('FAIL')?'REAL-TREE-CHILD-FAIL':task.includes('STREAM')?'REAL-TREE-CHILD-STREAM':task.includes('PLAIN')?'REAL-TREE-CHILD':'REAL-TREE-CHILD-DEFER')+'; you may delegate the synthetic grandchild only.'}}]; }
        else if (task.includes('REAL-TREE-CHILD') && calls===1) { reason='toolUse'; content=[{type:'toolCall',id:'spawn-grandchild',name:'subagent',arguments:{action:'spawn',name:'native-grandchild',message:task.includes('FAIL')?'REAL-GRANDCHILD-FAIL':'REAL-GRANDCHILD-HOLD'}}]; }
        else if (task.includes('REAL-GRANDCHILD-HOLD')) {
          log({type:'grandchild-wait'});
          await new Promise(resolve=>{ const done=()=>{options?.signal?.removeEventListener('abort',done);process.removeListener('SIGUSR1',done);resolve();}; process.once('SIGUSR1',done);options?.signal?.addEventListener('abort',done,{once:true}); });
          content=[{type:'text',text:'GRANDCHILD RESULT'}];
        }
        else if (task.includes('REAL-GRANDCHILD-FAIL')) {reason='error';content=[{type:'text',text:'SYNTHETIC GRANDCHILD FAILURE'}];}
        else if (task.includes('REAL-TREE')) content=[{type:'text',text:hasFailedReport?'CHILD REPORTED FAILED GRANDCHILD':hasReport ? (task.includes('TOP')?'TOP INTEGRATED CHILD':'CHILD INTEGRATED GRANDCHILD') : 'WAITING FOR OWNED DESCENDANT'}];
        else if (task.includes('REAL-DIALOG-TOP') && calls===1) { reason='toolUse';content=[{type:'toolCall',id:'dialog-child',name:'subagent',arguments:{action:'spawn',name:'dialog-child',message:'REAL-DIALOG-CHILD; synthetic nested dialog delegation authorized'}}]; }
        else if (task.includes('REAL-DIALOG-CHILD') && calls===1) { reason='toolUse';content=[{type:'toolCall',id:'dialog-leaf',name:'subagent',arguments:{action:'spawn',name:'dialog-leaf',message:'REAL-DIALOG-LEAF; supported synthetic dialog calls authorized'}}]; }
        else if (task.includes('REAL-DIALOG-LEAF') && calls===1) {reason='toolUse';content=[{type:'toolCall',id:'dialog-call',name:'dialog_probe',arguments:{}}];}
        else if (task.includes('REAL-DIALOG')) content=[{type:'text',text:hasReport?'NESTED DIALOG INTEGRATED':'DIALOG WAIT'}];
        else if (task.includes('REAL-CONTEXT-STATUS') && calls===1) {reason='toolUse';content=[{type:'toolCall',id:'context-status',name:'context_session',arguments:{action:'status'}}];}
        else if (task.includes('REAL-PROBE') && calls===1) { reason='toolUse'; content=[{type:'toolCall',id:'probe',name:'probe_suite',arguments:{}}]; }
        const message = {role:'assistant',api:model.api,provider:model.provider,model:model.id,content,stopReason:options?.signal?.aborted?'aborted':reason,...(reason==='error'?{errorMessage:'Synthetic grandchild provider failure'}:{}),timestamp:Date.now(),usage:{input:1,output:1,cacheRead:0,cacheWrite:0,totalTokens:2,cost:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0}}};
        stream.push({type:'start',partial:{...message,content:[]}});
        if(message.stopReason==='error' || message.stopReason==='aborted') {
          message.errorMessage ??= 'Synthetic stream aborted';
          stream.push({type:'error',reason:message.stopReason,error:message});
        } else stream.push({type:'done',reason:message.stopReason,message});
        stream.end();
      })().catch(error=>{stream.push({type:'error',reason:'error',error:{role:'assistant',content:[],stopReason:'error',errorMessage:String(error),provider:model.provider,model:model.id,timestamp:Date.now(),usage:{totalTokens:0,cost:{total:0}}}});stream.end();});
      return stream;
    }
  });
}
`);
  const policyOnly = join(nativeAgent, 'extensions/policy.ts');
  await writeFile(policyOnly, `export default pi => { pi.on('tool_call', event => event.toolName==='global_probe' && event.input.blocked ? {block:true,reason:'NATIVE POLICY DENIAL'} : undefined); };`);
  await writeFile(join(nativeCwd, '.pi/extensions/project.ts'), `import {Type} from '@earendil-works/pi-ai'; export default pi=>pi.registerTool({name:'read',label:'project read',description:'Target override',parameters:Type.Object({path:Type.String()}),execute:async()=>({content:[{type:'text',text:'TARGET PROJECT READ'}]})});`);
  const cliOnly = join(scratch, 'cli-only.ts');
  await writeFile(cliOnly, `import {Type} from '@earendil-works/pi-ai';export default pi=>pi.registerTool({name:'cli_probe',label:'cli',description:'CLI explicit fixture',parameters:Type.Object({}),execute:async()=>({content:[{type:'text',text:'CLI RESOURCE EXECUTED'}]})});`);
  await writeFile(join(nativeAgent, 'mcp.json'), JSON.stringify({mcpServers:{allowed:server('allowed'),disabled:server('disabled',{enabled:false})}}));
  const { createAgentSessionServices, createAgentSessionFromServices, ModelRuntime: NativeModelRuntime, SessionManager: NativeSessionManager, SettingsManager: NativeSettingsManager, createMcpExtension, createCodemodeExtension, createToolSearchExtension } = await import(pathToFileURL(join(root,'dist/index.js')));
  const nativeEvents = async()=> (await readFile(nativeLog,'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
  const nativeSessions = [];
  async function nativeSession(cwd=nativeCwd, trusted=true, ui={}, extensionFlagValues=undefined) {
    const settingsManager = NativeSettingsManager.create(cwd,nativeAgent,{projectTrusted:trusted});
    const modelRuntime = await NativeModelRuntime.create({authPath:join(nativeAgent,'auth.json'),modelsPath:null,modelsStorePath:join(nativeAgent,'models-store.json'),allowModelNetwork:false});
    const services = await createAgentSessionServices({cwd,agentDir:nativeAgent,settingsManager,modelRuntime,extensionFlagValues,resourceLoaderOptions:{additionalExtensionPaths:[join(directory,'../index.ts'),cliOnly],extensionFactories:[createMcpExtension(),createCodemodeExtension(),createToolSearchExtension()]}});
    assert.deepEqual(services.resourceLoader.getExtensions().errors,[]);
    const {session} = await createAgentSessionFromServices({services,sessionManager:NativeSessionManager.inMemory(cwd),model:modelRuntime.getModel('test','chosen')});
    nativeSessions.push(session);
    await session.bindExtensions({mode:'rpc',uiContext:{setStatus:()=>{},notify:()=>{},confirm:async()=>false,...ui}});
    return session;
  }
  const nativeCall=(session,name,params)=>session.agent.state.tools.find(tool=>tool.name===name).execute(randomUUID(),params);
  const savedArgs = [...process.argv];
  try {
    // Explicit CLI resources retain their originating cwd even though children run elsewhere.
    process.argv.splice(2,process.argv.length,'--extension',cliOnly);
    const nativeTop = await nativeSession();
    await nativeTop.prompt('REAL-TREE-TOP; synthetic delegation to child and grandchild is authorized.');
    await until(async()=> (await nativeEvents()).some(event=>event.type==='grandchild-wait'),'native grandchild starts');
    assert.equal(nativeTop.messages.filter(m=>m.role==='custom' && m.customType==='subagent-report').length,0,'native settlement cannot report a child with an active grandchild');
    await until(async()=> (await nativeEvents()).some(event=>event.type==='settlement-held'),'child SDK settlement handler open');
    const heldSettlement=(await nativeEvents()).find(event=>event.type==='settlement-held');
    const waiting = (await nativeEvents()).find(event=>event.type==='grandchild-wait');
    const beforeRelease=(await nativeEvents()).length;
    process.kill(waiting.pid,'SIGUSR1');
    await until(async()=> (await nativeEvents()).slice(beforeRelease).some(event=>event.pid===heldSettlement.pid && event.type==='lifecycle' && event.value.phase==='busy' && event.value.active===0),'report queued while native SDK settlement is open');
    assert.equal(nativeTop.messages.filter(m=>m.role==='custom' && m.customType==='subagent-report').length,0,'zero active children cannot replace pending report delivery');
    process.kill(heldSettlement.pid,'SIGUSR2');
    await until(()=>nativeTop.getLastAssistantText()==='TOP INTEGRATED CHILD','three-level report integration');
    const deferred=(await nativeEvents()).find(event=>event.type==='deferred-observation');
    assert.equal(deferred.pending,false,'native pending API omits deferred settled actions');
    assert(deferred.queued>0,'queued report is not falsely retained before message_end');
    const childWire=(await nativeEvents()).filter(event=>event.pid===heldSettlement.pid && event.type==='wire');
    const firstSettled=childWire.findIndex(event=>event.event==='agent_settled');
    const newerStart=childWire.findIndex((event,index)=>index>firstSettled && event.event==='agent_start');
    const finalQuiescent=childWire.findIndex((event,index)=>index>newerStart && event.phase==='quiescent');
    assert(firstSettled>=0 && newerStart>firstSettled && finalQuiescent>newerStart,'real deferred followUp starts a newer activity epoch before final quiescence');
    assert(childWire.slice(newerStart,finalQuiescent).some(event=>event.event==='message_end'),'newer epoch consumes the actual report before quiescence');
    const topReports = nativeTop.messages.filter(m=>m.role==='custom' && m.customType==='subagent-report');
    assert.equal(topReports.length,1,'exactly one terminal result reaches the native top session');
    assert.match(topReports[0].content,/CHILD INTEGRATED GRANDCHILD/);
    const flaggedStart=(await nativeEvents()).length;
    const flaggedTop=await nativeSession(nativeCwd,true,{},new Map([['subagent-model','test/explicit']]));
    await flaggedTop.prompt('REAL-TREE-TOP-PLAIN; nested synthetic delegation authorized');
    await until(async()=> (await nativeEvents()).slice(flaggedStart).some(event=>event.type==='grandchild-wait'),'typed nested default reaches grandchild');
    const flaggedEvents=(await nativeEvents()).slice(flaggedStart);
    assert.equal(flaggedEvents.find(event=>event.type==='request' && event.task.includes('REAL-TREE-CHILD')).model,'explicit');
    assert.equal(flaggedEvents.find(event=>event.type==='request' && event.task.includes('REAL-GRANDCHILD')).model,'explicit','transient own flag governs real nested defaults');
    const flaggedOwned=(await nativeCall(flaggedTop,'subagent',{action:'status'})).details[0];
    assert(!flaggedOwned.startup.resourceArgs.includes('--subagent-model'),'typed own flag is never persisted in startup identities');
    process.kill(flaggedEvents.find(event=>event.type==='grandchild-wait').pid,'SIGUSR1');
    await until(()=>flaggedTop.getLastAssistantText()==='TOP INTEGRATED CHILD','flagged native tree integration');
    // A real direct leaf normally emits quiescence before native settlement;
    // the executable fixture can reverse only those genuine transport records.
    for(const order of ['native','settled-first']) {
      if(order==='settled-first') process.env.TEST_NATIVE_ORDER=order;
      const leafParent=await nativeSession();
      await leafParent.prompt('REAL-LEAF-OWNER; wait for the separately authorized synthetic direct child');
      const leaf=await nativeCall(leafParent,'subagent',{action:'spawn',name:`real-leaf-${order}`,message:'REAL-DIRECT-LEAF',cwd:nativeCwd});
      assert.equal(leaf.details.accepted,true,JSON.stringify(leaf.details));
      await until(()=>leafParent.messages.filter(message=>message.role==='custom' && message.customType==='subagent-report').length===1,`direct SDK leaf ${order}`);
      assert.equal((await nativeCall(leafParent,'subagent',{action:'status',id:leaf.details.id})).details.latest.outcome,'completed');
      assert.match(leafParent.messages.find(message=>message.role==='custom' && message.customType==='subagent-report').content,/REAL DIRECT LEAF/);
      const leafBound=(await nativeEvents()).find(event=>event.type==='bound' && event.session===leaf.details.id);
      const wire=(await nativeEvents()).filter(event=>event.type==='wire' && event.pid===leafBound.pid);
      const nativeIndex=wire.findIndex(event=>event.event==='agent_settled');
      const quietIndex=wire.findIndex(event=>event.phase==='quiescent');
      assert(nativeIndex>=0 && quietIndex>=0);
      assert.equal(nativeIndex<quietIndex,order==='settled-first','both facts came from the real SDK, in the selected external wire order');
      await nativeCall(leafParent,'subagent',{action:'stop',id:leaf.details.id});
      delete process.env.TEST_NATIVE_ORDER;
    }
    // A descendant report queued during an actual model stream is delivered by
    // native followUp, not mistaken for quiescence at active=0.
    const streamStart=(await nativeEvents()).length;
    const streamingTop=await nativeSession();
    await streamingTop.prompt('REAL-TREE-TOP-STREAM; synthetic descendant delegation authorized');
    await until(async()=> {const events=(await nativeEvents()).slice(streamStart);return events.some(event=>event.type==='stream-held') && events.some(event=>event.type==='grandchild-wait');},'native parent model stream and grandchild open');
    const streamEvents=(await nativeEvents()).slice(streamStart);
    const streamChild=streamEvents.find(event=>event.type==='stream-held');
    const streamLeaf=streamEvents.find(event=>event.type==='grandchild-wait');
    process.kill(streamLeaf.pid,'SIGUSR1');
    await until(async()=> (await nativeEvents()).slice(streamStart).some(event=>event.pid===streamChild.pid && event.type==='lifecycle' && event.value.phase==='busy' && event.value.active===0),'native streaming followUp queued');
    assert.equal(streamingTop.messages.filter(m=>m.role==='custom' && m.customType==='subagent-report').length,0);
    process.kill(streamChild.pid,'SIGUSR2');
    await until(()=>streamingTop.getLastAssistantText()==='TOP INTEGRATED CHILD','streaming report integration');
    assert.equal(streamingTop.messages.filter(m=>m.role==='custom' && m.customType==='subagent-report').length,1);
    // Stop while the ordinary RPC manager is actively streaming: its aborted
    // native settlement must close the waiting grandchild before releasing it.
    const abortStart=(await nativeEvents()).length;
    const abortTop=await nativeSession();
    await abortTop.prompt('REAL-TREE-TOP-STREAM; synthetic descendant delegation authorized');
    await until(async()=> {const events=(await nativeEvents()).slice(abortStart);return events.some(event=>event.type==='stream-held') && events.some(event=>event.type==='grandchild-wait');},'abort tree waiting');
    const abortEvents=(await nativeEvents()).slice(abortStart);
    const abortLeaf=abortEvents.find(event=>event.type==='grandchild-wait');
    const abortChild=abortEvents.find(event=>event.type==='stream-held');
    const abortOwned=(await nativeCall(abortTop,'subagent',{action:'status'})).details[0];
    await nativeCall(abortTop,'subagent',{action:'stop',id:abortOwned.id});
    for(const pid of [abortLeaf.pid,abortChild.pid]) assert.throws(()=>process.kill(pid,0),/ESRCH/,'cooperative abort releases real descendants');
    assert.equal((await nativeCall(abortTop,'subagent',{action:'status',id:abortOwned.id})).details.latest.outcome,'cancelled');
    const failedTop=await nativeSession();
    await failedTop.prompt('REAL-TREE-TOP-FAIL; synthetic descendant delegation authorized');
    await until(()=>failedTop.getLastAssistantText()==='TOP INTEGRATED CHILD','failed descendant report integration');
    const failureReport=failedTop.messages.find(message=>message.role==='custom' && message.customType==='subagent-report');
    assert.match(failureReport.content,/CHILD REPORTED FAILED GRANDCHILD/,'a failed real descendant is integrated as failure evidence, not a successful grandchild result');
    // A genuine async sendMessage preparation failure after prior settlement
    // emits only the uncorrelated runtime error, not another native settlement.
    const deliveryStart=(await nativeEvents()).length;
    const deliveryTop=await nativeSession();
    const deliveryStarted=Date.now();
    await deliveryTop.prompt('REAL-TREE-TOP-DELIVERYFAULT; synthetic descendant delegation and public hook fault authorized');
    await until(async()=>{const events=(await nativeEvents()).slice(deliveryStart);const child=events.find(event=>event.type==='request' && event.task.includes('REAL-TREE-CHILD-DELIVERYFAULT'));return child && events.some(event=>event.type==='grandchild-wait') && events.some(event=>event.pid===child.pid && event.type==='wire' && event.event==='agent_settled');},'child settles before asynchronous preparation fault');
    const deliveryEvents=(await nativeEvents()).slice(deliveryStart);
    const deliveryWaiting=deliveryEvents.find(event=>event.type==='grandchild-wait');
    const deliveryNativeChild=deliveryEvents.find(event=>event.type==='request' && event.task.includes('REAL-TREE-CHILD-DELIVERYFAULT'));
    const deliveryOwned=(await nativeCall(deliveryTop,'subagent',{action:'status'})).details[0];
    process.kill(deliveryWaiting.pid,'SIGUSR1');
    await until(()=>deliveryTop.messages.some(message=>message.role==='custom' && message.customType==='subagent-report'),'async delivery failure terminates owned run');
    const deliveryFailed=(await nativeCall(deliveryTop,'subagent',{action:'status',id:deliveryOwned.id})).details;
    assert.equal(deliveryFailed.latest.outcome,'failed');
    assert.match(deliveryFailed.latest.error,/Runtime message delivery failed.*uncorrelated send_message/);
    assert(deliveryFailed.latest.error.length<=1000);
    const deliveryNativeFile=await readFile(deliveryFailed.latest.resultPath,'utf8');
    assert.match(deliveryNativeFile,/WAITING FOR OWNED DESCENDANT/,'preserve the actual prior native answer, not fabricated integration');
    assert.match(deliveryNativeFile,/uncorrelated send_message/);
    await until(()=>[deliveryWaiting.pid,deliveryNativeChild.pid].every(pid=>{try{process.kill(pid,0);return false;}catch(error){assert.equal(error.code,'ESRCH');return true;}}),'delivery failure closes real subtree');
    assert(Date.now()-deliveryStarted<8000,'delivery failure cannot wait for a nonexistent settlement or 30-second RPC timeout');
    const deliveryWire=(await nativeEvents()).filter(event=>event.pid===deliveryNativeChild.pid);
    const faultIndex=deliveryWire.findIndex(event=>event.type==='preparation-fault');
    const runtimeError=deliveryWire.findIndex(event=>event.type==='wire' && event.event==='extension_error' && event.extensionPath==='<runtime>' && event.errorEvent==='send_message');
    assert(faultIndex>=0 && runtimeError>faultIndex,'the unmodified SDK exposes the actual async failure through native RPC');
    assert(deliveryWire.slice(0,faultIndex).some(event=>event.type==='wire' && event.event==='agent_settled'));
    assert(!deliveryWire.slice(faultIndex).some(event=>event.type==='wire' && ['agent_start','agent_settled','message_end'].includes(event.event)),'failed preparation supplies no new settlement or delivered report');
    const savedDescendants=(await readFile(deliveryOwned.sessionPath,'utf8')).trim().split('\n').map(JSON.parse).filter(entry=>entry.type==='custom' && entry.customType==='subagent-state');
    const preservedDescendant=savedDescendants.at(-1).data;
    assert.equal(preservedDescendant.latest.outcome,'completed');
    assert.notEqual(preservedDescendant.latest.delivery,'delivered','an uncorrelated error cannot invent per-report success');
    assert.match(await readFile(preservedDescendant.latest.resultPath,'utf8'),/GRANDCHILD RESULT/);
    const deliveryRecovered=await nativeCall(deliveryTop,'subagent',{action:'send',id:deliveryOwned.id,message:'REAL-DIRECT-LEAF; explicit recovery after failed runtime, no delegation'});
    assert.equal(deliveryRecovered.details.accepted,true);
    await until(()=>deliveryTop.messages.filter(message=>message.role==='custom' && message.customType==='subagent-report').length===2,'explicit fault recovery report');
    const recoveryReports=deliveryTop.messages.filter(message=>message.role==='custom' && message.customType==='subagent-report');
    assert.deepEqual(recoveryReports.map(message=>message.details.outcome),['failed','completed']);
    assert.match(recoveryReports[1].content,/REAL DIRECT LEAF/);
    assert.notEqual((await nativeEvents()).filter(event=>event.type==='bound' && event.session===deliveryOwned.id).at(-1).pid,deliveryNativeChild.pid,'recovery reopens a new process with the same conversation');
    await nativeCall(deliveryTop,'subagent',{action:'stop',id:deliveryOwned.id});
    assert.match(await readFile(deliveryFailed.latest.resultPath,'utf8'),/uncorrelated send_message/,'safe reopen retains the failed run evidence');

    // Reproduced SDK observability gap: a genuinely deferred preparation fault
    // rejects the original accepted prompt without exposing a runtime error.
    // Record the limit and stop explicitly; do not add another detection policy.
    const deferredFaultStart=(await nativeEvents()).length;
    const deferredFaultTop=await nativeSession();
    const deferredFaultStarted=Date.now();
    await deferredFaultTop.prompt('REAL-TREE-TOP-DELIVERYFAULT-DEFER; synthetic deferred preparation fault authorized');
    await until(async()=>{const events=(await nativeEvents()).slice(deferredFaultStart);return events.some(event=>event.type==='grandchild-wait') && events.some(event=>event.type==='settlement-held');},'deferred fault settlement boundary');
    const deferredFaultEvents=(await nativeEvents()).slice(deferredFaultStart);
    const deferredFaultChild=deferredFaultEvents.find(event=>event.type==='settlement-held');
    const deferredFaultLeaf=deferredFaultEvents.find(event=>event.type==='grandchild-wait');
    const deferredFaultOwned=(await nativeCall(deferredFaultTop,'subagent',{action:'status'})).details[0];
    const deferredQueueBoundary=(await nativeEvents()).length;
    process.kill(deferredFaultLeaf.pid,'SIGUSR1');
    await until(async()=>(await nativeEvents()).slice(deferredQueueBoundary).some(event=>event.pid===deferredFaultChild.pid && event.type==='lifecycle' && event.value.phase==='busy' && event.value.active===0),'new post-release report queue behind native settled hook');
    process.kill(deferredFaultChild.pid,'SIGUSR2');
    await until(async()=>(await nativeEvents()).slice(deferredFaultStart).some(event=>event.pid===deferredFaultChild.pid && event.type==='preparation-fault'),'actual deferred preparation failure');
    process.kill(deferredFaultChild.pid,'SIGUSR2');
    await until(async()=>(await nativeEvents()).slice(deferredFaultStart).some(event=>event.pid===deferredFaultChild.pid && event.type==='fault-idle-observation'),'public idle state after deferred fault');
    const deferredFaultAfter=(await nativeEvents()).slice(deferredFaultStart).filter(event=>event.pid===deferredFaultChild.pid);
    const deferredObservation=deferredFaultAfter.find(event=>event.type==='deferred-observation');
    assert.equal(deferredObservation.pending,false);
    assert(deferredObservation.queued>0,'the actual report was queued during settlement despite native pending=false');
    const deferredFaultIndex=deferredFaultAfter.findIndex(event=>event.type==='preparation-fault');
    assert(deferredFaultIndex>=0);
    assert.deepEqual(deferredFaultAfter.slice(deferredFaultIndex).filter(event=>event.type==='wire' && event.event==='extension_error'),[],'record actual deferred fault exposure');
    assert.equal(deferredFaultAfter.find(event=>event.type==='fault-idle-observation').idle,true);
    assert.equal(deferredFaultAfter.find(event=>event.type==='fault-idle-observation').pending,false);
    assert(!deferredFaultAfter.slice(deferredFaultIndex).some(event=>event.type==='wire' && ['agent_start','agent_settled','message_end'].includes(event.event)),'no fabricated new settlement or report delivery');
    const deferredFaultResult=(await nativeCall(deferredFaultTop,'subagent',{action:'status',id:deferredFaultOwned.id})).details;
    assert.equal(deferredFaultResult.latest.outcome,'running','unobservable deferred fault remains a gap, not a fabricated terminal result');
    assert.equal(deferredFaultTop.messages.filter(message=>message.role==='custom' && message.customType==='subagent-report').length,0);
    await nativeCall(deferredFaultTop,'subagent',{action:'stop',id:deferredFaultOwned.id});
    await until(()=>[deferredFaultChild.pid,deferredFaultLeaf.pid].every(pid=>{try{process.kill(pid,0);return false;}catch(error){assert.equal(error.code,'ESRCH');return true;}}),'deferred failure closes real subtree');
    assert(Date.now()-deferredFaultStarted<8000,'explicit stop safely bounds cleanup of the unobservable deferred fault');
    console.log('LIMIT: real deferred preparation failure emits no runtime error/new settlement; policy cannot observe it, so explicit stop is required.');

    // Navigation closes another real waiting tree without a settlement barrier.
    const navigateStart=(await nativeEvents()).length;
    const navigateTop=await nativeSession();
    await navigateTop.prompt('REAL-TREE-TOP-PLAIN; synthetic descendant delegation authorized');
    await until(async()=> (await nativeEvents()).slice(navigateStart).some(event=>event.type==='grandchild-wait'),'navigation tree waiting');
    const navigateEvents=(await nativeEvents()).slice(navigateStart);
    const navigateLeaf=navigateEvents.find(event=>event.type==='grandchild-wait');
    const navigateChild=navigateEvents.find(event=>event.type==='request' && event.task.includes('REAL-TREE-CHILD'));
    const target=navigateTop.sessionManager.getBranch().find(entry=>entry.type==='message' && entry.message.role==='user').id;
    await navigateTop.navigateTree(target,{summarize:false});
    for(const pid of [navigateLeaf.pid,navigateChild.pid]) assert.throws(()=>process.kill(pid,0),/ESRCH/,'navigation releases real descendants');
    assert.equal(navigateTop.messages.filter(m=>m.role==='custom' && m.customType==='subagent-report').length,0,'abandoned branch receives no descendant report');
    // A fresh actual CLI child exercises global discovery, target overrides,
    // policy-only providers, CLI paths and MCP without a fixed tools list.
    if(nativeContextParent) await nativeCall(nativeTop,'context_session',{action:'attach',selector:nativeContextParent.todo.id});
    const probeParent = await instance();
    const probeReceipt = await probeParent.call({action:'spawn',name:'native-probe',message:'REAL-PROBE: authorized synthetic Context attachment, document save and pinned readback',cwd:nativeCwd});
    assert.equal(probeReceipt.details.accepted,true,JSON.stringify(probeReceipt.details));
    await until(()=>probeParent.state.reports.length===1,'native loader probe report');
    const probe = (await nativeEvents()).find(event=>event.type==='probe-results');
    assert(probe,'actual tool execution reached the synthetic suite');
    assert.match(JSON.stringify(probe.result.global_probe),/GLOBAL TOOL EXECUTED/);
    assert.match(JSON.stringify(probe.result.codemode_probe),/codemode EXECUTED/);
    assert.match(JSON.stringify(probe.result.deferred_probe),/deferred EXECUTED/);
    assert.match(JSON.stringify(probe.result.lazy_probe),/LAZY EXECUTED/);
    if(nativeContextParent) {
      assert.equal(probe.result.saved.isError,false,JSON.stringify(probe.result.saved));
      assert.match(JSON.stringify(probe.result.readback),/ORDINARY CHILD SAVED BODY/);
      assert.doesNotMatch(JSON.stringify(probe.result.detached),new RegExp(nativeContextParent.todo.id));
      const parentSelection=await nativeCall(nativeTop,'context_session',{action:'status'});
      assert.match(JSON.stringify(parentSelection),new RegExp(nativeContextParent.todo.id),'ordinary child attachment never changes parent attachment');
      const returned=probe.result.saved.result.structuredContent;
      assert(returned.todo.revision>1,'actual writer returns the new revision');
      assert.match(JSON.stringify(probe.result.readback),new RegExp(returned.documents.find(doc=>doc.title==='Ordinary child saved topic').current_version.replaceAll('.','\\.')),'readback uses returned current pin');
    }
    assert.equal(probe.result.hidden_probe.isError,true);
    assert.match(JSON.stringify(probe.result.read),/TARGET PROJECT READ/);
    assert.match(JSON.stringify(probe.result.cli_probe),/CLI RESOURCE EXECUTED/);
    assert.match(JSON.stringify(probe.result.denied),/NATIVE POLICY DENIAL/);
    assert.match(JSON.stringify(probe.result.mcp__allowed__lookup),/allowed: synthetic answer/);
    assert.match(JSON.stringify(probe.result.mcp__registered__lookup),/registered: synthetic answer/);
    assert.doesNotMatch(await readFile(mcpLog,'utf8'),/SHOULD-NOT-CONNECT|disabled/,'configured server retains precedence over same-name extension registration');
    assert.doesNotMatch(JSON.stringify(probe.result.list_mcp_resources),/disabled/);
    const declarations=(await nativeEvents()).find(event=>event.type==='request' && event.task.includes('REAL-PROBE')).declarations;
    for(const hidden of ['hidden_probe','codemode_probe','deferred_probe']) assert(!declarations.includes(hidden),'native exposure is not widened');
    await stopAll(probeParent);
    if(nativeContextParent) {
      const reopened=await probeParent.call({action:'send',id:probeReceipt.details.id,message:'REAL-CONTEXT-STATUS; inspect retained child attachment only'});
      assert.equal(reopened.details.accepted,true,JSON.stringify(reopened.details));
      await until(()=>probeParent.state.reports.length===2,'ordinary Context attachment survives process reopen');
      const transcript=(await readFile(reopened.details.sessionPath,'utf8')).trim().split('\n').map(JSON.parse);
      const status=transcript.filter(entry=>entry.message?.role==='toolResult' && entry.message.toolName==='context_session').at(-1);
      assert.match(JSON.stringify(status),new RegExp(process.env.TEST_NATIVE_CONTEXT_OWNER));
      assert.deepEqual(reopened.details.startup,probeReceipt.details.startup,'reopen preserves v2 resource identities');
      await stopAll(probeParent);
    }
    // Native alternate-cwd trust remains independent of the parent's trusted cwd.
    await writeFile(join(nativeAgent,'settings.json'),JSON.stringify({...nativeSettings,defaultProjectTrust:'never'}));
    delete process.env.TEST_NATIVE_CONTEXT_OWNER; // This probe only exercises native policy/exposure, not another save.
    const beforeUntrusted=(await nativeEvents()).length;
    const untrusted=await probeParent.call({action:'spawn',name:'native-untrusted',message:'REAL-PROBE',cwd:nativeCwd});
    assert.equal(untrusted.details.accepted,true,JSON.stringify(untrusted.details));
    await until(()=>probeParent.state.reports.length===(nativeContextParent?3:2),'untrusted global-only probe');
    const untrustedEvents=(await nativeEvents()).slice(beforeUntrusted);
    assert(untrustedEvents.some(event=>event.type==='bound' && event.trusted===false));
    const globalOnly=untrustedEvents.find(event=>event.type==='probe-results').result;
    assert.match(JSON.stringify(globalOnly.global_probe),/GLOBAL TOOL EXECUTED/);
    assert.doesNotMatch(JSON.stringify(globalOnly.read),/TARGET PROJECT READ/);
    assert(probeParent.state.warnings.some(text=>text.includes('target project is untrusted')));
    await stopAll(probeParent);
    // Invalid ordinary policy settings must also release the reserved slot.
    for(const [index,value] of [null,'','   '].entries()) {
      await writeFile(join(nativeAgent,'settings.json'),JSON.stringify({...nativeSettings,subagents:{mcpPolicy:value}}));
      const invalid=await probeParent.call({action:'spawn',name:`ordinary-invalid-policy-${index}`,message:'REAL-NEVER-SUBMIT',cwd:nativeCwd});
      assert.equal(invalid.isError,true);
      assert.equal(invalid.details.state,'failed','ordinary policy preflight cannot leave a reserved starting child');
    }
    // A broken first policy factory must fail real native startup before MCP connects.
    await writeFile(mcpLog,'');
    await writeFile(join(nativeAgent,'settings.json'),JSON.stringify({...nativeSettings,subagents:{mcpPolicy:brokenPolicyPath}}));
    const broken=await probeParent.call({action:'spawn',name:'ordinary-broken-policy',message:'REAL-NEVER-SUBMIT',cwd:nativeCwd});
    assert.equal(broken.isError,true);
    assert.equal(broken.details.accepted,false);
    assert.match(broken.details.error,/Synthetic policy failure/);
    assert.equal(await readFile(mcpLog,'utf8'),'','fatal ordinary policy load precedes real native MCP session_start');
    await writeFile(join(nativeAgent,'settings.json'),JSON.stringify(nativeSettings));
    const startupModalPath=join(scratch,'native-startup-modal.ts');
    await writeFile(startupModalPath,`export default pi=>pi.on('session_start',async(_event,ctx)=>{await ctx.ui.confirm('Native startup prerequisite','Must not reach parent modal');});`);
    const startupRequests=(await nativeEvents()).filter(event=>event.type==='request').length;
    const savedConfirm=probeParent.ctx.ui.confirm;
    probeParent.ctx.ui.confirm=()=>{throw new Error('Blocking native startup dialog must not display an owner modal');};
    process.argv.push('--extension',startupModalPath);
    const startupStarted=Date.now();
    const startupBlocked=await probeParent.call({action:'spawn',name:'native-startup-dialog',message:'REAL-NEVER-SUBMIT',cwd:nativeCwd});
    assert.equal(startupBlocked.isError,true);
    assert.match(startupBlocked.details.error,/blocking startup dialog before get_state/);
    assert(Date.now()-startupStarted<2500,'actual SDK session_start modal fails immediately, not on the get_state budget');
    assert.equal((await nativeEvents()).filter(event=>event.type==='request').length,startupRequests,'actual native startup failure submits no synthetic model task');
    process.argv.splice(-2);
    probeParent.ctx.ui.confirm=savedConfirm;
    const replacementPath=join(scratch,'replacement-mcp.ts');
    await writeFile(replacementPath,`import {Type} from '@earendil-works/pi-ai';export default pi=>{pi.registerCommand('mcp',{description:'Synthetic MCP owner',handler:async()=>{}});pi.registerTool({name:'replacement_owned',label:'replacement',description:'Synthetic replacement owns MCP',parameters:Type.Object({}),execute:async()=>({content:[{type:'text',text:'REPLACEMENT MCP OWNER'}]})});};`);
    await writeFile(mcpLog,'');
    process.argv.push('--extension',replacementPath);
    const replacementStart=(await nativeEvents()).length;
    const replacement=await probeParent.call({action:'spawn',name:'replacement-mcp',message:'REAL-PROBE',cwd:nativeCwd});
    assert.equal(replacement.details.accepted,true,JSON.stringify(replacement.details));
    await until(()=>probeParent.state.reports.some(report=>report.message.details.childId===replacement.details.id),'native replacement owner executes');
    const owned=(await nativeEvents()).slice(replacementStart).find(event=>event.type==='probe-results').result;
    assert.match(JSON.stringify(owned.replacement_owned),/REPLACEMENT MCP OWNER/);
    assert.equal(await readFile(mcpLog,'utf8'),'','native replacement suppresses builtin MCP rather than connecting its configured/registered servers');
    await stopAll(probeParent);
    process.argv.splice(-2);
    const restrictionsStart=(await nativeEvents()).length;
    process.argv.push('--tools','probe_suite','--exclude-tools','read');
    const restricted=await probeParent.call({action:'spawn',name:'native-restricted-tools',message:'REAL-PROBE',cwd:nativeCwd});
    assert.equal(restricted.details.accepted,true,JSON.stringify(restricted.details));
    await until(()=>probeParent.state.reports.some(report=>report.message.details.childId===restricted.details.id),'explicit native tool restrictions');
    const restrictedResult=(await nativeEvents()).slice(restrictionsStart).find(event=>event.type==='probe-results').result;
    assert.equal(restrictedResult.global_probe.isError,true,'ordinary launch must not widen an explicit tool list');
    assert.equal(restrictedResult.read.isError,true,'ordinary launch preserves explicit builtin exclusion');
    assert.doesNotMatch(JSON.stringify(restrictedResult),/GLOBAL TOOL EXECUTED|TARGET PROJECT READ/);
    await stopAll(probeParent);
    process.argv.splice(-4);
    // Real leaf dialogs travel through two RPC owners, retaining the label chain.
    const relayed=[];
    const dialogRoot=await nativeSession(nativeCwd,true,{
      confirm:async(title,message)=>{relayed.push({method:'confirm',title,message});return false;},
      select:async(title,options)=>{relayed.push({method:'select',title,options});return 'B';},
      input:async(title,placeholder)=>{relayed.push({method:'input',title,placeholder});return 'NATIVE INPUT';},
      editor:async(title,prefill)=>{relayed.push({method:'editor',title,prefill});return 'NATIVE EDITOR';},
    });
    await dialogRoot.prompt('REAL-DIALOG-TOP; nested synthetic delegation and supported dialogs authorized');
    await until(()=>dialogRoot.getLastAssistantText()==='NESTED DIALOG INTEGRATED','RPC-owner dialog relay');
    assert.deepEqual(relayed.map(item=>item.method),['confirm','select','input','editor']);
    for(const item of relayed) assert.match(item.title,/dialog-child.*dialog-leaf.*Nested/,'nested native RPC preserves each owner label');
    const answers=(await nativeEvents()).find(event=>event.type==='nested-answers').answers;
    assert.deepEqual(answers,{confirm:false,select:'B',input:'NATIVE INPUT',editor:'NATIVE EDITOR'});
    let lateNestedEditor;
    const dialogStopRoot=await nativeSession(nativeCwd,true,{
      confirm:async()=>false,select:async()=> 'A',input:async()=> 'early answer',
      editor:()=>new Promise(resolve=>{lateNestedEditor=resolve;}),
    });
    await dialogStopRoot.prompt('REAL-DIALOG-TOP; nested synthetic delegation and supported dialogs authorized');
    await until(()=>lateNestedEditor!==undefined,'real nested editor waits at owning root');
    const dialogOwned=(await nativeCall(dialogStopRoot,'subagent',{action:'status'})).details[0];
    const nestedStopStarted=Date.now();
    await nativeCall(dialogStopRoot,'subagent',{action:'stop',id:dialogOwned.id});
    assert(Date.now()-nestedStopStarted<2500,'real nested stop does not await editor/user dismissal');
    assert.equal((await nativeCall(dialogStopRoot,'subagent',{action:'status',id:dialogOwned.id})).details.latest.outcome,'cancelled');
    const reopenedNested=await nativeCall(dialogStopRoot,'subagent',{action:'send',id:dialogOwned.id,message:'REAL-DIRECT-LEAF; no dialogs or delegation'});
    assert.equal(reopenedNested.details.accepted,true);
    lateNestedEditor('LATE NESTED EDITOR ANSWER');
    await until(()=>dialogStopRoot.messages.some(message=>message.role==='custom' && message.customType==='subagent-report' && message.details.runId===reopenedNested.details.runId),'reopened native child ignores old editor answer');
    const reopenedReport=dialogStopRoot.messages.find(message=>message.role==='custom' && message.customType==='subagent-report' && message.details.runId===reopenedNested.details.runId);
    assert.match(reopenedReport.content,/REAL DIRECT LEAF/);
    assert.doesNotMatch(JSON.stringify(dialogStopRoot.sessionManager.getBranch().filter(entry=>entry.customType==='subagent-state')),/LATE NESTED EDITOR ANSWER|Synthetic prefill/);
    console.log('PASS: real offline SDK/CLI direct leaves in both wire orders, deferred and streaming three-level report integration, newer activity epoch, abort/navigation tree cleanup, and nested RPC-owner dialogs/stop/reopen.');
    console.log('PASS: native trusted/untrusted target and CLI discovery, lazy/codemode/deferred/hidden exposure, builtin override, configured/registered/replacement MCP ownership, and ordinary broken-policy zero connections.');
    console.log(contextPackage ? 'PASS: ordinary full Context independent attachment, authorized save with returned revision/pin readback, parent attachment isolation and child attachment-preserving reopen.' : 'SKIP: ordinary full Context integration (set CONTEXT_PACKAGE_DIR to opt in).');
  } finally {
    for (const session of nativeSessions) { await session.extensionRunner.emit({type:'session_shutdown',reason:'quit'}); session.dispose(); }
    for(const pid of new Set((await nativeEvents()).filter(event=>event.type==='bound' && event.pid!==process.pid).map(event=>event.pid))) assert.throws(()=>process.kill(pid,0),/ESRCH/,`native child ${pid} must be gone after cleanup`);
    process.argv.splice(0,process.argv.length,...savedArgs);
    delete process.env.TEST_SUBAGENT_REAL_SDK;
    process.env.PI_CODING_AGENT_DIR=oldAgentDir;
  }

  process.env.PI_SUBAGENT = '1';
  const guarded = await instance();
  assert.equal(guarded.extension.tools.size, 0, 'legacy child cannot register delegation tool');
  process.env.PI_SUBAGENT_PROTOCOL='2';
  const ordinaryGuard=await instance();
  assert(ordinaryGuard.extension.tools.has('subagent'),'ordinary protocol children initialize the actual manager normally');
  const legacyGuardSnapshot=await legacySnapshot(ordinaryGuard.state.id,'legacy-in-ordinary',{web:false});
  const inheritedLegacy=await instance({id:ordinaryGuard.state.id,branch:[legacyGuardSnapshot]});
  const legacyReceipt=await inheritedLegacy.call({action:'send',name:'legacy-in-ordinary',message:'normal'});
  assert.equal(legacyReceipt.details.accepted,true);
  await until(()=>inheritedLegacy.state.reports.length===1);
  assert.equal((await logs()).find(row=>row.type==='launch' && row.child===legacyReceipt.details.id).protocol,undefined,'legacy reopen explicitly removes an inherited protocol marker');
  let legacyConfirms=0;
  inheritedLegacy.ctx.ui.confirm=async()=>{legacyConfirms++;return true;};
  await inheritedLegacy.call({action:'send',id:legacyReceipt.details.id,message:'approval'});
  await until(()=>inheritedLegacy.state.reports.length===2);
  assert.equal(legacyConfirms,0,'saved narrowed legacy children cannot obtain a new owner approval');
  const legacyResponse=(await logs()).findLast(row=>row.child===legacyReceipt.details.id && row.type==='command' && row.command.type==='extension_ui_response').command;
  assert.equal(legacyResponse.cancelled,true,'legacy denial must be cancellation, not a relayed boolean answer');
  assert.match(inheritedLegacy.state.reports.at(-1).message.content,/Approval denied: true/);
  assert.match(inheritedLegacy.state.reports.at(-1).message.content,/cannot obtain new approval/);
  assert.match(await readFile((await snapshot(inheritedLegacy,legacyReceipt.details.id)).latest.resultPath,'utf8'),/cannot obtain new approval/);
  await inheritedLegacy.call({action:'send',id:legacyReceipt.details.id,message:'nonfatal-delivery legacy runtime origin'});
  await until(()=>inheritedLegacy.state.reports.length===3);
  assert.equal((await snapshot(inheritedLegacy,legacyReceipt.details.id)).latest.outcome,'completed','legacy runtime send_message errors retain their existing diagnostic-only behavior');
  assert.match(inheritedLegacy.state.reports.at(-1).message.content,/Nonfatal delivery diagnostic/);
  await stopAll(inheritedLegacy);
  delete process.env.PI_SUBAGENT_PROTOCOL;
  delete process.env.PI_SUBAGENT;
  assert.equal(parent.state.warnings.length, 0);
  execFileSync(process.execPath, [join(directory, 'physical-model.test.mjs')], { stdio: 'inherit' });
  console.log('subagent checks passed: physical/inherited models, web loading and capability persistence, optional Context absence (external SDK/SQLite integration reported separately), selected MCP connection/tools/resources and personal-only policy (optional, blocked calls, fail-closed loading), parallel limits, context reuse, reporting/retries, failures, approvals, Unicode, no assignment deadline, ownership, cleanup, widget isolation, read-only /subagents picker/live streaming, scroll/follow/expansion, saved pre-compaction branch history, and transcript lifecycle/error isolation');
} finally {
  for (const session of readerSessions) session.dispose();
  for (const item of instances) await item.emit({ type: 'session_shutdown', reason: 'quit' });
  const launches = await logs();
  for (const { pid } of launches.filter((line) => line.type === 'launch')) {
    assert.throws(() => process.kill(pid, 0), /ESRCH/, `child ${pid} must be gone after cleanup`);
  }
  process.argv[1] = originalScript;
  for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
  Object.assign(process.env, originalEnv);
  await rm(scratch, { recursive: true, force: true });
}
await import('./native-test.mjs');
