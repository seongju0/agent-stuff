// Pi's real SDK must retain the selected physical model and appended instructions across compaction.
// Only model responses are synthetic; no provider requests or user state.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
const packageRoot = process.env.PI_TEST_PACKAGE_ROOT ?? join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), '@earendil-works/pi-coding-agent');
const root = await mkdtemp(join(tmpdir(), 'pi-physical-model-test-'));
try {
  const { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } = await import(pathToFileURL(join(packageRoot, 'dist/index.js')));
  const settingsManager = SettingsManager.inMemory({ cacheWarming: 'off', compaction: { enabled: false }, retry: { enabled: false } });
  const marker = 'Synthetic worker instruction: preserve the assigned read-only boundary.';
  const guidance = join(root, 'instructions.md');
  await writeFile(guidance, marker);
  const resourceLoader = new DefaultResourceLoader({ cwd: root, agentDir: root, settingsManager, appendSystemPrompt: [guidance], noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true });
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
    await session.setModel(modelRuntime.getModel('openai', 'gpt-6.1-sol'));
    await session.prompt('Synthetic physical-model turn.');
    const beforeCompaction = session.messages.filter(message => message.role === 'assistant').at(-1);
    assert(beforeCompaction?.provider === 'openai' && beforeCompaction.model === 'gpt-6.1-sol');
    sessionManager.appendCompaction('Summary without model or appended guidance.', null, 1000);
    const compaction = sessionManager.getBranch().find(entry => entry.type === 'compaction');
    assert(compaction && !compaction.summary.includes(marker), 'summary does not carry the appended instruction');
    session.refreshContext();
    await session.prompt('Synthetic physical-model turn after compaction.');
    assert.equal(requests.length, 2);
    const systemInstructions = request => JSON.stringify(request.messages.filter(message => message.role === 'system'));
    assert(systemInstructions(requests[0]).includes(marker), 'appended instructions reach the model before compaction');
    assert(systemInstructions(requests[1]).includes(marker), 'appended instructions reach the model after compaction without relying on the summary');
    assert.equal(session.model.provider, 'openai');
    assert.equal(session.model.id, 'gpt-6.1-sol');
    const responses = session.messages.filter(message => message.role === 'assistant').slice(-2);
    assert(responses.length > 0);
    assert(responses.every(message => message.provider === 'openai' && message.model === 'gpt-6.1-sol'), 'actual agent dispatch retains the explicitly selected physical model across compaction');
  } finally {
    session.dispose();
  }

  console.log('subagent SDK: physical model and appended instructions survive compaction and reach actual agent dispatch (synthetic responses).');
} finally {
  await rm(root, { recursive: true, force: true });
}
