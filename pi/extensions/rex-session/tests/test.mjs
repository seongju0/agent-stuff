import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm, chmod, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Only the vendor CLI boundary is fake. Pi's loader, session allocation, model
// validation, mailbox persistence, and extension lifecycle are real.
const root = await mkdtemp(join(tmpdir(), 'rex-session-test-'));
const environment = { ...process.env };
const packageRoot = process.env.PI_TEST_PACKAGE_ROOT ?? join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), '@earendil-works/pi-coding-agent');
const timers = new Set();
const realInterval = global.setInterval;
const realClear = global.clearInterval;
const instances = [];
const runs = [];
try {
  process.env.PI_CODING_AGENT_DIR = root;
  process.env.HOME = root;
  process.env.TMPDIR = root;
  process.env.TEST_REX_ROOT = root;
  process.env.REX_SERVER = 'unix:///explicit-local';
  delete process.env.HERDR_RESEARCH_DIR;
  delete process.env.HERDR_RESEARCH_WORKER;
  process.env.PATH = `${root}:${process.env.PATH}`;
  global.setInterval = (callback) => { const timer = { callback, unref() {} }; timers.add(timer); return timer; };
  global.clearInterval = (timer) => timers.delete(timer);
  await writeFile(join(root, 'calls.jsonl'), '');
  const fake = String.raw`#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const root = process.env.TEST_REX_ROOT;
const args = process.argv.slice(2);
fs.appendFileSync(path.join(root, 'calls.jsonl'), JSON.stringify(args) + '\n');
fs.appendFileSync(path.join(root, 'servers.jsonl'), JSON.stringify(process.env.REX_SERVER ?? null) + '\n');
if (args.shift() !== '--autostart=false') throw Error('Must not start services');
const statePath = path.join(root, 'state.json');
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
function reply(value) { console.log(JSON.stringify(value)); }
if (args[0] === 'whoami') reply({ endpoint: process.env.REX_SERVER ?? 'unix:///fake', host_id: 'local' });
else if (args[0] === 'ls') reply({ sessions: [{ session_id: 'session:caller', label: 'Caller' }, { session_id: 'session:other', label: 'Other' }, { session_id: 'session:dup1', label: 'Duplicate' }, { session_id: 'session:dup2', label: 'Duplicate' }] });
else if (args[0] === 'session' && args[1] === 'inspect') reply({ session_id: args[2] });
else if (args[0] === 'window' && args[1] === 'new') {
  const argv = args.slice(args.indexOf('--') + 1);
  if (argv[0] !== 'env') throw Error('Expected explicit child environment');
  const file = argv[argv.indexOf('--session') + 1];
  const entries = fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
  const delimiter = argv.indexOf('--');
  if (delimiter >= 0 && !process.env.TEST_UNCONFIRMED) entries.push({ type: 'message', message: { role: 'user', content: [{ type: 'text', text: argv.at(-1) }] } });
  if (process.env.TEST_WRONG_SESSION) entries[0].id = 'wrong';
  fs.writeFileSync(file, entries.map(JSON.stringify).join('\n') + '\n');
  const n = ++state.next;
  const id = 'block:child-' + n;
  state.blocks[id] = { session: args[args.indexOf('-s') + 1], window: 'window:child-' + n };
  fs.writeFileSync(statePath, JSON.stringify(state));
  reply({ block_ids: [id], window_id: 'window:child-' + n });
  if (process.env.TEST_PARTIAL_EXIT) process.exitCode = 1;
} else if (args[0] === 'block' && args[1] === 'inspect') {
  const block = state.blocks[args[2]];
  if (!block) throw Error('Unknown block');
  reply({ session_id: block.session, block: { block_id: args[2], window_id: block.window, host_id: process.env.TEST_FOREIGN ? 'remote' : 'local' } });
} else if (args[0] === 'block' && args[1] === 'call') {
  if (args.at(-1) === 'process') reply({ last_exit: process.env.TEST_EXITED ? { exit_code: 1 } : null, child: { pid: Number(process.env.TEST_PI_PID) } });
  else if (args.at(-1) === 'program_status') reply({ records: [{ app: 'pi', state: 'idle' }] });
  else throw Error('Unexpected block method');
} else throw Error('Unexpected Rex command: ' + JSON.stringify(args));
`;
  await writeFile(join(root, 'rex'), fake);
  await chmod(join(root, 'rex'), 0o700);
  await writeFile(join(root, 'state.json'), JSON.stringify({ next: 0, blocks: { 'block:caller': { session: 'session:caller', window: 'window:caller' } } }));
  process.env.TEST_PI_PID = String(process.pid);
  const { loadExtensions, createExtensionRuntime } = await import(pathToFileURL(join(packageRoot, 'dist/core/extensions/loader.js')));
  const extensionPath = join(dirname(dirname(fileURLToPath(import.meta.url))), 'index.ts');
  async function instance(id, branch = [], worker) {
    const activate = () => {
      process.env.REX_BLOCK = worker?.terminalId ?? 'block:caller';
      process.env.REX_RESEARCH_DIR = worker?.run ?? '';
      process.env.REX_RESEARCH_WORKER = worker?.id ?? '';
    };
    activate();
    const runtime = createExtensionRuntime();
    const state = { branch: structuredClone(branch), messages: [], queued: [], warnings: [], busy: false };
    runtime.appendEntry = (customType, data) => state.branch.push({ type: 'custom', customType, data: structuredClone(data) });
    runtime.sendMessage = (message, options) => {
      state.messages.push({ message, options });
      if (state.busy) state.queued.push(message);
      else state.branch.push({ type: 'custom_message', ...structuredClone(message) });
    };
    const loaded = await loadExtensions([extensionPath], root, undefined, runtime);
    assert.deepEqual(loaded.errors, []);
    const extension = loaded.extensions[0];
    const models = [{ provider: 'test', id: 'physical' }, { provider: 'test', id: 'router', api: 'pi-virtual' }];
    const ctx = { cwd: root, mode: 'tui', model: models[0],
      sessionManager: { getSessionId: () => id, getBranch: () => state.branch },
      modelRegistry: { find: (provider, name) => models.find(m => m.provider === provider && m.id === name), getAvailable: () => models },
      ui: { notify: message => state.warnings.push(message) }, hasPendingMessages: () => state.queued.length > 0 };
    const emit = async type => { activate(); for (const handler of extension.handlers.get(type) ?? []) await handler({ type }, ctx); };
    const call = async (name, params, signal) => { activate(); return extension.tools.get(name).definition.execute('test', params, signal, undefined, ctx); };
    const item = { state, ctx, emit, call, activate, extension };
    instances.push(item);
    await emit('session_start');
    return item;
  }
  const calls = async () => (await readFile(join(root, 'calls.jsonl'), 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse);
  const launches = async () => (await calls()).filter(args => args[1] === 'window' && args[2] === 'new');
  const tick = async () => { for (const timer of [...timers]) await timer.callback(); };
  const parent = await instance('parent');
  await writeFile(join(root, 'brief.md'), 'Assigned question');
  await writeFile(join(root, 'system.md'), 'Session-wide guidance');
  await mkdir(join(root, 'shareable'));
  const result = await parent.call('rex_new_session', { workspace: 'Other', model: 'test/physical', handoff: 'brief.md', appendSystemPrompt: 'system.md' });
  assert.equal(result.details.backend, 'rex');
  assert.equal(result.details.workspaceId, 'session:other');
  assert.equal(result.details.tabId, 'window:child-1');
  assert.equal(result.details.terminalId, 'block:child-1');
  assert.equal(result.details.deliveryState, 'accepted');
  const selectedServers = (await readFile(join(root, 'servers.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
  assert(selectedServers.length > 0);
  assert(selectedServers.every(server => server === 'unix:///explicit-local'), 'every CLI operation preserves the explicitly selected local server');
  const invocation = (await launches())[0];
  assert(invocation.includes('--focus=false'));
  assert(invocation.includes('--shell=none'));
  assert(invocation.includes(`REX_RESEARCH_DIR=`));
  assert.equal(invocation[invocation.indexOf('--append-system-prompt') + 1], join(root, 'system.md'));
  assert.equal((await parent.call('rex_new_session', {})).details.launchState, 'started');
  const before = (await launches()).length;
  await assert.rejects(parent.call('rex_new_session', { model: 'test/missing' }), /unavailable/);
  await assert.rejects(parent.call('rex_new_session', { model: 'test/router' }), /physical model/);
  await assert.rejects(parent.call('rex_new_session', { workspace: 'Duplicate' }), /ambiguous/);
  await assert.rejects(parent.call('rex_research_start', { tasks: [{ label: 'Wrong', brief: 'Question' }], workspace: 'Other' }), /caller's Rex session/);
  process.env.REX_SERVER = 'https://remote';
  const beforeRemote = (await calls()).length;
  await assert.rejects(parent.call('rex_new_session', {}), /local Rex server/);
  await assert.rejects(parent.call('rex_research_start', { tasks: [{ label: 'Remote', brief: 'Must not launch' }] }), /local Rex server/);
  assert.deepEqual((await calls()).slice(beforeRemote), [
    ['--autostart=false', 'whoami', '--json'],
    ['--autostart=false', 'whoami', '--json'],
  ], 'remote selection is refused at identification, without launch or target commands');
  process.env.REX_SERVER = 'unix:///explicit-local';
  assert.equal((await launches()).length, before);
  process.env.TEST_EXITED = '1';
  await assert.rejects(parent.call('rex_new_session', {}), /live terminal/);
  delete process.env.TEST_EXITED;
  process.env.TEST_WRONG_SESSION = '1';
  const failed = await parent.call('rex_new_session', { handoff: 'brief.md' });
  delete process.env.TEST_WRONG_SESSION;
  assert.equal(failed.isError, true);
  assert.equal(failed.details.session.deliveryState, 'unconfirmed');
  assert(failed.details.session.terminalId);
  assert(failed.details.message.includes('do not blindly relaunch'));

  process.env.TEST_PARTIAL_EXIT = '1';
  const partialExit = await parent.call('rex_new_session', {});
  delete process.env.TEST_PARTIAL_EXIT;
  assert.equal(partialExit.isError, true);
  assert(partialExit.details.session.terminalId, 'nonzero CLI receipt retains partial block ID');
  assert(partialExit.details.session.tabId, 'nonzero CLI receipt retains partial window ID');

  const launched = await parent.call('rex_research_start', { tasks: [{ label: 'One', brief: 'Investigate synthetic source only' }], appendSystemPrompt: 'system.md', reportDirectory: 'shareable' });
  const run = launched.details;
  runs.push(run.run);
  assert.equal(run.status, 'launched');
  const session = run.workers[0].session;
  assert.equal(session.workspaceId, 'session:caller');
  const initial = (await readFile(session.sessionPath, 'utf8')).trim().split('\n').map(JSON.parse);
  assert.equal(initial[1].customType, 'rex-research-worker');
  assert((await readFile(session.appendSystemPrompt, 'utf8')).includes('or spawn agents'));
  const worker = await instance(session.sessionId, initial, { run: run.run, id: 'worker-1', terminalId: session.terminalId });
  await assert.rejects(worker.call('rex_new_session', {}), /cannot spawn/);
  await assert.rejects(worker.call('rex_research_start', { tasks: [{ label: 'Nested', brief: 'No' }] }), /cannot spawn/);
  await assert.rejects(worker.call('rex_research_report', { summary: 'sensitive summary', report: 'inline findings' }), /existing shareable file path/);
  await writeFile(join(root, 'private.md'), 'private');
  await symlink(join(root, 'private.md'), join(root, 'shareable', 'escape.md'));
  await assert.rejects(worker.call('rex_research_report', { summary: 'sensitive', report: join(root, 'shareable', 'escape.md') }), /inside the assigned/);
  const report = join(root, 'shareable', 'reviewed.md');
  await writeFile(report, '# Sanitized report');
  await worker.call('rex_research_report', { summary: 'MUST NOT LEAK', report });
  const mailFiles = (await readdir(run.run)).filter(name => name.endsWith('.mail.json'));
  const mail = JSON.parse(await readFile(join(run.run, mailFiles[0]), 'utf8'));
  assert.equal(mail.summary, `Shareable report: ${report}`);
  assert(!JSON.stringify(mail).includes('MUST NOT LEAK'));
  parent.state.busy = true;
  await tick();
  assert.equal(parent.state.messages.length, 1);
  assert.equal(parent.state.messages[0].options.deliverAs, 'followUp');
  await tick();
  assert.equal(parent.state.messages.length, 1, 'pending queue deduplication');
  parent.state.queued = [];
  await parent.emit('agent_settled');
  parent.state.busy = false;
  await tick();
  assert.equal(parent.state.messages.length, 2, 'cleared follow-up is retried');
  await tick();
  assert.equal(parent.state.messages.length, 2, 'durable branch deduplication');
  await parent.call('rex_research_guide', { run: run.run, worker: 'worker-1', guidance: 'Follow up on uncertainty' });
  await tick();
  assert(worker.state.messages.some(item => item.message.content.includes('Follow up on uncertainty')));
  await worker.call('rex_research_report', { summary: 'ignored', report });
  await tick();
  assert.equal(parent.state.messages.length, 3, 'updated report has its own mailbox identity');
  const stranger = await instance('stranger', parent.state.branch);
  await assert.rejects(stranger.call('rex_research_guide', { run: run.run, worker: 'worker-1', guidance: 'No' }), /does not own/);
  await assert.rejects(instance('fork', initial, { run: run.run, id: 'worker-1', terminalId: session.terminalId }), /different Pi session/);
  await assert.rejects(parent.call('rex_research_guide', { run: run.run, worker: 'worker-1', guidance: 'No' }), /changed Pi sessions/);
  const inlineRun = (await parent.call('rex_research_start', { tasks: [{ label: 'Public', brief: 'Read public sources' }] })).details;
  runs.push(inlineRun.run);
  const inlineSession = inlineRun.workers[0].session;
  const inlineEntries = (await readFile(inlineSession.sessionPath, 'utf8')).trim().split('\n').map(JSON.parse);
  // Persisted identity restores the worker even without inherited environment.
  const resumedWorker = await instance(inlineSession.sessionId, inlineEntries);
  const submitted = await resumedWorker.call('rex_research_report', { summary: 'Public summary', report: '# Public findings' });
  assert.equal(await readFile(submitted.details.report, 'utf8'), '# Public findings');
  await parent.emit('session_shutdown');
  const resumedParent = await instance('parent', parent.state.branch);
  await tick();
  assert.equal(resumedParent.state.messages.length, 1, 'restore delivers only new reports, not previously durable mail');
  assert(resumedParent.state.messages[0].message.content.includes('Public summary'));
  // Other integrations' persisted entries cannot become Rex-controlled workers.
  const legacy = await instance('legacy', [{ type: 'custom', customType: 'herdr-research-run', data: { ...run, dir: run.run, owner: 'legacy' } }]);
  await assert.rejects(legacy.call('rex_research_guide', { run: run.run, worker: 'worker-1', guidance: 'No' }), /does not own/);
  // Current handoff skill and persistent guidance flow through Pi's real SDK.
  {
    const skillsDir = join(dirname(dirname(dirname(dirname(fileURLToPath(import.meta.url))))), 'skills');
    const guidance = join(root, 'compaction-guidance.md');
    await writeFile(guidance, 'Do not spawn agents; share files only.');
    const { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } = await import(pathToFileURL(join(packageRoot, 'dist/index.js')));
    const settingsManager = SettingsManager.inMemory({ cacheWarming: 'off', compaction: { enabled: false }, retry: { enabled: false } });
    const skillRoutes = [['handoff', 'rex_new_session']];
    const skillPaths = skillRoutes.map(([name]) => join(skillsDir, name, 'SKILL.md'));
    const resourceLoader = new DefaultResourceLoader({ cwd: root, agentDir: root, settingsManager, appendSystemPrompt: [guidance], additionalSkillPaths: skillPaths, noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true });
    await resourceLoader.reload();
    const access = `e30.${Buffer.from(JSON.stringify({ 'https://api.openai.com/auth': { chatgpt_account_id: 'synthetic-account' } })).toString('base64url')}.synthetic`;
    await writeFile(join(root, 'auth.json'), JSON.stringify({ 'openai': { type: 'oauth', access, refresh: 'synthetic', expires: Date.now() + 3600000, accountId: 'synthetic-account' } }), { mode: 0o600 });
    const modelRuntime = await ModelRuntime.create({ authPath: join(root, 'auth.json'), modelsPath: null, modelsStorePath: join(root, 'models-store.json'), allowModelNetwork: false });
    await modelRuntime.setRuntimeApiKey('anthropic', 'synthetic-test-key');
    const sessionManager = SessionManager.inMemory(root);
    sessionManager.appendMessage({ role: 'user', content: 'Old conversation content.', timestamp: Date.now() });
    const { session } = await createAgentSession({ cwd: root, agentDir: root, model: modelRuntime.getModels('anthropic')[0], modelRuntime, settingsManager, sessionManager, resourceLoader, tools: [] });
    try {
      const { AssistantMessageEventStream } = await import(pathToFileURL(join(packageRoot, 'node_modules/@earendil-works/pi-ai/dist/utils/event-stream.js')));
      const requests = [];
      session.agent.streamFunction = (model, context) => {
        requests.push(structuredClone(context));
        const stream = new AssistantMessageEventStream();
        const message = { role: 'assistant', content: [{ type: 'text', text: 'Synthetic response.' }], api: model.api, provider: model.provider, model: model.id, stopReason: 'stop', timestamp: Date.now(), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } };
        stream.push({ type: 'done', reason: 'stop', message });
        stream.end();
        return stream;
      };
      const marker = 'Do not spawn agents; share files only.';
      assert(session.systemPrompt.includes(marker));
      await session.prompt('Synthetic question before compaction.');
      sessionManager.appendCompaction('Summary without analyst instructions.', null, 1000);
      session.refreshContext();
      assert(session.systemPrompt.includes(marker), 'appended guidance survives conversation compaction');
      await session.prompt('Continue after compaction.');
      assert.equal(requests.length, 2);
      assert(requests.every(request => JSON.stringify(request).includes(marker)), 'guidance reaches the model before and after compaction, not merely a file');
      assert(!sessionManager.getBranch().find(entry => entry.type === 'compaction').summary.includes(marker));

      const loadedSkills = resourceLoader.getSkills();
      assert.deepEqual(loadedSkills.diagnostics.filter(diagnostic => skillPaths.includes(diagnostic.path)), []);
      for (const [name, tool] of skillRoutes) {
        const skill = loadedSkills.skills.find(skill => skill.name === name);
        assert(skill && skill.disableModelInvocation, `${name} must load as an explicitly invoked skill`);
        assert(parent.extension.tools.has(tool), `${name}'s launch tool must be registered`);
        await session.prompt(`/skill:${name} SYNTHETIC_REQUEST_${name}`);
        const user = requests.at(-1).messages.filter(message => message.role === 'user').at(-1);
        const expanded = typeof user.content === 'string' ? user.content : user.content.filter(item => item.type === 'text').map(item => item.text).join('\n');
        assert(expanded.includes(`<skill name="${name}" location="${skill.filePath}">`), `${name} command must expand through Pi's real skill loader`);
        assert(expanded.includes(tool) && expanded.includes(`SYNTHETIC_REQUEST_${name}`), `${name} must deliver its launch instructions and supplied request to the model`);
      }
      assert.equal(requests.length, 3);

      await session.setModel(modelRuntime.getModel('openai', 'gpt-6.1-sol'));
      await session.prompt('Synthetic physical-model turn.');
      const beforeCompaction = session.messages.filter(message => message.role === 'assistant').at(-1);
      assert(beforeCompaction?.provider === 'openai' && beforeCompaction.model === 'gpt-6.1-sol');
      sessionManager.appendCompaction('Summary without model guidance.', null, 1000);
      session.refreshContext();
      await session.prompt('Synthetic physical-model turn after compaction.');
      assert.equal(session.model.provider, 'openai');
      assert.equal(session.model.id, 'gpt-6.1-sol');
      const responses = session.messages.filter(message => message.role === 'assistant').slice(-2);
      assert(responses.length > 0);
      assert(responses.every(message => message.provider === 'openai' && message.model === 'gpt-6.1-sol'), 'actual agent dispatch retains the explicitly selected physical model across compaction');
    } finally {
      session.dispose();
    }

  }
  console.log('rex-session: synthetic CLI launch, partial effects, model/local gates, research mailboxes, file-only transport and real Pi handoff/compaction flows passed');
} finally {
  for (const item of instances) await item.emit('session_shutdown');
  global.setInterval = realInterval;
  global.clearInterval = realClear;
  for (const key of Object.keys(process.env)) if (!(key in environment)) delete process.env[key];
  Object.assign(process.env, environment);
  await rm(root, { recursive: true, force: true });
  for (const dir of runs) await rm(dir, { recursive: true, force: true });
}
execFileSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'id.test.mjs')], { stdio: 'inherit' });
