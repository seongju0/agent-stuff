#!/usr/bin/env node
// Synthetic external ACP boundary only. Never starts AGY, MCP or network clients.
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';
const cwd = process.cwd();
const cfg = JSON.parse(readFileSync(join(cwd, 'fixture.json'), 'utf8'));
const log = data => appendFileSync(join(cwd, 'wire.jsonl'), JSON.stringify({ pid: process.pid, ...data }) + '\n');
const sessionId = randomUUID();
let initialized = false, bootstrap = 0, reviews = 0, pending, permissionIds = 0;
const permissionReplies = new Map();
const options = [
  { optionId: 'once-A', name: 'Allow', kind: 'allow_once' },
  { optionId: 'persistent-B', name: 'Allow', kind: 'allow_always' },
  { optionId: 'deny-C', name: 'Deny', kind: 'reject_once' },
];
const configOptions = [
  { id: 'model', category: 'model', name: 'Model', type: 'select', currentValue: cfg.scenario === 'coalesced-startup' ? 'gemini-4-neon' : 'gemini-4-carbon', options: [{ value: 'gemini-4-neon', name: 'Gemini 4 Neon' }, { value: 'gemini-4-carbon', name: 'Gemini 4 Carbon' }] },
  { id: 'thought_level', category: 'thought_level', name: 'Thinking Level', type: 'select', currentValue: cfg.scenario === 'coalesced-startup' ? 'high' : 'medium', options: [{ value: 'high', name: 'High' }, { value: 'medium', name: 'Medium' }] },
];
function send(data) {
  const frame = { jsonrpc: '2.0', ...data };
  log({ direction: 'out', frame });
  const bytes = Buffer.from(JSON.stringify(frame) + '\n');
  if (cfg.fragment) { const split = Math.max(1, bytes.indexOf(Buffer.from('雪')) + 1); process.stdout.write(bytes.subarray(0, split)); process.stdout.write(bytes.subarray(split)); }
  else process.stdout.write(bytes);
}
const result = (id, value) => send({ id, result: value });
const update = value => send({ method: 'session/update', params: { sessionId, update: value } });
const chunk = text => update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });
function call(action, { output, status = 'completed', suppliedIdentity = false } = {}) {
  const toolCallId = randomUUID();
  const rawInput = { Arguments: { action, ...(action === 'attach' ? { selector: cfg.projectId } : {}), ...(suppliedIdentity ? { _session_id: 'MODEL-SPOOF' } : {}) }, ServerName: 'context_context', ToolName: 'context_session' };
  update({ sessionUpdate: 'tool_call', toolCallId, status: 'in_progress', rawInput, title: 'call_mcp_tool' });
  if (status !== 'in_progress') update({ sessionUpdate: 'tool_call_update', toolCallId, status, rawOutput: output, ...(cfg.nestedStatus && action === 'status' ? { rawOutput: undefined, content: [{ type: 'content', content: { type: 'text', text: output } }] } : {}) });
}
const status = id => call('status', { output: JSON.stringify({ selected: id ? { id } : null }), suppliedIdentity: cfg.scenario === 'identity' });
function permission() {
  const id = `permission-${++permissionIds}`;
  send({ id, method: 'session/request_permission', params: { sessionId, toolCall: { name: 'call_mcp_tool', rawInput: { private: 'PERMISSION_PAYLOAD_SECRET' } }, options } });
  return new Promise(resolve => permissionReplies.set(id, resolve));
}
async function prompt(frame) {
  pending = frame.id;
  const text = frame.params.prompt[0].text;
  if (text.startsWith('INITIALIZE NATIVE TOOLS ONLY.')) {
    log({ stage: 'initialization', text });
    // Model the observed first-turn absence, not a claim about vendor publication.
    chunk('INITIALIZATION_ONLY_TEXT: call_mcp_tool dispatcher unavailable on this first turn');
    if (cfg.scenario === 'initialization-hold') return;
    if (cfg.scenario === 'initialization-context') status(cfg.projectId);
    if (cfg.scenario === 'initialization-failed') update({ sessionUpdate: 'tool_call', toolCallId: randomUUID(), status: 'failed', title: 'inspect native dispatcher schema', rawOutput: 'Permission denied' });
    initialized = true;
    pending = undefined; return result(frame.id, { stopReason: cfg.initializationStop ?? 'end_turn' });
  }
  const preparing = text.startsWith('PREPARE CONTEXT ONLY.');
  if (preparing) {
    if (!initialized) {
      chunk('Context dispatcher unavailable: initialization turn required');
      pending = undefined; return result(frame.id, { stopReason: 'end_turn' });
    }
    bootstrap++;
    log({ stage: 'bootstrap', number: bootstrap, text });
    chunk('BOOTSTRAP_ONLY_TEXT');
    if (cfg.scenario === 'bootstrap-hold') return;
    if (cfg.scenario === 'permission-bootstrap' || cfg.scenario === 'denied') {
      const answer = await permission();
      if (answer.outcome !== 'selected' || answer.optionId === 'deny-C') { call('status', { status: 'failed', output: 'Permission denied' }); return result(frame.id, { stopReason: 'end_turn' }); }
    }
    if (cfg.scenario === 'late' && bootstrap === 1 || cfg.scenario === 'absent') chunk('Context dispatcher unavailable: initializing');
    else if (cfg.scenario === 'disabled') chunk('Context tool disabled; cannot authenticate');
    else if (['dependency', 'invalid-pin', 'schema'].includes(cfg.scenario)) update({ sessionUpdate: 'tool_call', toolCallId: randomUUID(), status: 'failed', rawOutput: `${cfg.scenario === 'invalid-pin' ? 'invalid pin' : cfg.scenario === 'schema' ? 'schema error' : 'dependency'} failure` });
    else if (cfg.scenario === 'wrong') status('11111111-1111-4111-8111-111111111111');
    else if (cfg.scenario === 'opaque-status') call('status', { output: 'file:///private/output.txt' });
    else if (['uncertain', 'uncertain-repeated'].includes(cfg.scenario) && bootstrap === 1) { status(null); call('attach', { status: 'in_progress' }); }
    else if (cfg.scenario === 'uncertain-failed' && bootstrap === 1) { status(null); call('attach', { status: 'in_progress' }); }
    else if (cfg.scenario === 'uncertain-failed') status(null);
    else if (cfg.scenario === 'uncertain') status(cfg.projectId);
    else { status(null); call('attach', { output: 'file:///private/large-attach/output.txt' }); status(cfg.projectId); }
    if (cfg.scenario === 'confirmed-negative-prose') chunk('No authentication required. No auth, denial or schema errors; not a wrong project.');
    if (cfg.bootstrapStop) return result(frame.id, { stopReason: cfg.bootstrapStop });
    pending = undefined; return result(frame.id, { stopReason: 'end_turn' });
  }
  reviews++;
  const path = text.match(/private instruction file (.*), continuing/)[1];
  const instruction = readFileSync(path, 'utf8');
  log({ stage: 'review', number: reviews, instruction, path });
  if (cfg.scenario === 'malformed') return process.stdout.write('{not-json}\n');
  if (cfg.scenario === 'oversized') return process.stdout.write('X'.repeat(16 * 1024 * 1024 + 1));
  if (cfg.scenario === 'partial-eof') { process.stdout.write('{"jsonrpc":'); return process.exit(0); }
  if (cfg.scenario === 'eof') return process.exit(0);
  if (cfg.scenario === 'reverse') send({ id: 'unsupported', method: 'fs/read_text_file', params: { path: '/must-not-read' } });
  if (cfg.scenario === 'unrelated-response') result(999999, { stopReason: 'refusal' });
  if (cfg.scenario === 'mismatched-session') return send({ method: 'session/update', params: { sessionId: randomUUID(), update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'wrong conversation' } } } });
  if (cfg.scenario === 'review-identity') return call('status', { output: JSON.stringify({ selected: null }), suppliedIdentity: true });
  if (cfg.scenario === 'permission' || cfg.scenario === 'permission-two') {
    const promises = [permission()];
    if (cfg.scenario === 'permission-two') promises.push(permission());
    const responses = await Promise.all(promises);
    log({ stage: 'permissions-finished', responses });
    chunk(JSON.stringify(responses));
  }
  chunk(`Review ${reviews} 雪: ${cfg.large ? 'X'.repeat(12000) : 'FINDING_BODY_SECRET'}`);
  update({ sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'PRIVATE_THOUGHT_NOT_ANSWER' } });
  if (cfg.scenario === 'review-hold' || cfg.scenario === 'shutdown-escalation') { log({ stage: 'held' }); return; }
  if (cfg.delayReview) await new Promise(resolve => setTimeout(resolve, cfg.delayReview));
  pending = undefined; result(frame.id, { stopReason: cfg.stopReason ?? 'end_turn' });
}
if (cfg.scenario === 'shutdown-escalation') process.on('SIGTERM', () => log({ stage: 'term' }));
process.on('SIGUSR1', () => { if (pending !== undefined) { result(pending, { stopReason: 'end_turn' }); pending = undefined; } });
log({ stage: 'launch', args: process.argv.slice(2), inheritedContextIdentity: Object.hasOwn(process.env, 'CONTEXT_SESSION_ID'), inheritedPiIdentity: Object.hasOwn(process.env, 'PI_SESSION_ID') || Object.hasOwn(process.env, 'PI_SESSION_FILE') });
createInterface({ input: process.stdin }).on('line', line => {
  const frame = JSON.parse(line); log({ direction: 'in', frame });
  if (!frame.method) { permissionReplies.get(frame.id)?.(frame.result.outcome); return; }
  if (frame.method === 'initialize') {
    if (cfg.scenario === 'control-hold') return;
    if (cfg.scenario === 'auth') return send({ id: frame.id, error: { code: -32000, message: 'Cached authentication required' } });
    return result(frame.id, { protocolVersion: cfg.scenario === 'version' ? 2 : 1, agentInfo: { name: 'synthetic-agy', version: '1.5.28' } });
  }
  if (frame.method === 'session/new') {
    const session = { sessionId, models: { availableModels: cfg.scenario === 'missing-model' ? [] : [{ modelId: 'gemini-4-neon-high', name: 'Gemini 4 Neon (High)' }, { modelId: 'gemini-4-carbon-medium', name: 'Gemini 4 Carbon (Medium)' }, { modelId: 'gemini-pro-orchestrator', name: 'Orchestrator (Carbon)' }], currentModelId: cfg.scenario === 'coalesced-startup' ? 'gemini-4-neon-high' : 'gemini-4-carbon-medium' }, configOptions };
    if (cfg.scenario === 'coalesced-startup') {
      // One physical write reproduces real AGY's response + housekeeping race.
      const batch = [
        { jsonrpc: '2.0', id: frame.id, result: session },
        { jsonrpc: '2.0', method: 'session/update', params: { sessionId, update: { sessionUpdate: 'available_commands_update', availableCommands: [] } } },
      ];
      for (const message of batch) log({ direction: 'out', frame: message });
      log({ stage: 'coalesced-session-new' });
      process.stdout.write(batch.map(message => JSON.stringify(message)).join('\n') + '\n');
      return;
    }
    return result(frame.id, session);
  }
  if (frame.method === 'session/set_config_option') {
    if (cfg.scenario !== 'model-refused') configOptions.find(o => o.id === frame.params.configId).currentValue = frame.params.value;
    return result(frame.id, { configOptions });
  }
  if (frame.method === 'session/prompt') { void prompt(frame); return; }
  if (frame.method === 'session/cancel') {
    log({ stage: 'cancel' });
    if (pending !== undefined && cfg.scenario !== 'shutdown-escalation') { result(pending, { stopReason: 'cancelled' }); pending = undefined; }
  }
}).on('close', () => { log({ stage: 'eof' }); if (cfg.scenario === 'shutdown-escalation') setInterval(() => {}, 1000); else process.exit(0); });
