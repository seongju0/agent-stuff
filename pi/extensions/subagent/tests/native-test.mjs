// Synthetic files through the real extension loader and native owner. No child/model/service is started.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs, { mkdtemp, mkdir, writeFile, appendFile, readFile, rm, open, rename } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = process.env.PI_TEST_PACKAGE_ROOT ?? join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), '@earendil-works/pi-coding-agent');
const { loadExtensions, createExtensionRuntime, clearExtensionCache } = await import(pathToFileURL(join(root, 'dist/core/extensions/loader.js')));
const { createEventBus } = await import(pathToFileURL(join(root, 'dist/core/event-bus.js')));
const scratch = await mkdtemp(join(tmpdir(), 'oragama-owner-native-'));
const originalEnv = { ...process.env };
const originalArgs = [...process.argv];
const instances = [];
const directory = dirname(fileURLToPath(import.meta.url));
const header = (id, version = 3) => JSON.stringify({ type: 'session', version, id, timestamp: '2026-01-01T00:00:00Z', cwd: scratch }) + '\n';
const message = (id, parentId, text, timestamp = Number(id.replace(/\D/g, '')) || 1) => ({ type: 'message', id, parentId, message: { role: 'user', content: [{ type: 'text', text }], timestamp } });
const line = entry => JSON.stringify(entry) + '\n';
async function owner(file, childId = randomUUID()) {
  const id = randomUUID();
  const snapshot = { id: childId, owner: id, name: 'Synthetic saved child', cwd: scratch, directory: scratch, model: 'test/unused', requestedModel: 'test/unused', state: 'closed', sessionPath: file,
    latest: { id: randomUUID(), startedAt: 100, durationMs: 20, outcome: 'completed', delivery: 'queued', usage: { tokens: 0, cost: 0 } } };
  const bus = createEventBus();
  const runtime = createExtensionRuntime();
  runtime.appendEntry = (customType, data) => branch.push({ type: 'custom', customType, data: structuredClone(data) });
  const loaded = await loadExtensions([join(directory, '../index.ts')], scratch, bus, runtime);
  assert.deepEqual(loaded.errors, []);
  const extension = loaded.extensions[0];
  const branch = [{ type: 'custom', customType: 'subagent-state', data: snapshot }];
  const ctx = { mode: 'rpc', cwd: scratch, sessionManager: { getSessionId: () => id, getBranch: () => branch }, ui: { setStatus() {}, notify() {} }, isIdle: () => true, hasPendingMessages: () => false, isProjectTrusted: () => true };
  const emit = async type => { for (const handler of extension.handlers.get(type) ?? []) await handler({ type }, ctx); };
  await emit('session_start');
  const generation = randomUUID();
  const request = (action, input = {}, extra = {}) => new Promise((resolve, reject) => {
    const requestId = randomUUID();
    const timer = setTimeout(() => reject(new Error(`Native owner did not reply: ${action}`)), 5000);
    const off = bus.on('pi.subagent.native.reply.v1', result => { if (result.id === requestId) { clearTimeout(timer); off(); resolve(result); } });
    bus.emit('pi.subagent.native.request.v1', { v: 1, id: requestId, sessionId: id, generation, domain: 'subagent', action, input, ...extra });
  });
  const token = randomUUID();
  const input = { childId, watchToken: token };
  const item = { id, childId, snapshot, bus, request, input, ctx, emit, async page(options = {}) { const response = await request('page', { ...input, ...options }); assert.equal(response.ok, true, JSON.stringify(response)); return response.result; }, async refresh() { assert.equal((await request('watch', input)).ok, true); return item.page(); } };
  instances.push(item);
  return item;
}
try {
  process.env.PI_CODING_AGENT_DIR = scratch;
  process.env.HERDR_CHAT_HOST = '1';
  delete process.env.PI_SUBAGENT;
  // A >16M-character aggregate is read from bounded files, not get_entries/get_tree.
  const child = randomUUID(), file = join(scratch, 'large.jsonl');
  const rows = Array.from({ length: 1100 }, (_, i) => message(`e${i}`, i ? `e${i - 1}` : null, `row ${i}: ` + 'x'.repeat(16000), i + 1));
  await writeFile(file, header(child) + rows.map(line).join(''));
  const before = await readFile(file);
  const instance = await owner(file, child);
  assert.equal((await instance.request('describe')).result.version, 1);
  const listed = (await instance.request('list')).result.items[0];
  assert.equal(listed.processState, 'closed'); assert.equal(listed.runOutcome, 'completed'); assert.equal(listed.deliveryState, 'retained');
  assert(!('sessionPath' in listed));
  assert.equal((await instance.request('watch', instance.input)).ok, true);
  const competing = { ...instance.input, watchToken: randomUUID() };
  assert.equal((await instance.request('watch', competing)).error.code, 'inspector_in_use');
  await instance.request('unwatch', { watchToken: competing.watchToken });
  const first = await instance.page();
  assert(first.items.length > 0 && first.items.length <= 50);
  assert(Buffer.byteLength(JSON.stringify(first)) <= 256 * 1024);
  assert.match(first.items.at(-1).text, /row 1099/);
  assert(first.nextCursor);
  const older = await instance.page({ before: first.nextCursor });
  assert.notEqual(older.items.at(-1).key, first.items.at(-1).key);
  const detailRow = first.items.at(-1);
  const detail = await instance.request('detail', { ...instance.input, snapshotId: first.snapshotId, entryRef: detailRow.detail.text.entryRef, field: 'text' });
  assert.equal(detail.ok, true); assert.match(detail.result.text, /row 1099/);
  assert.equal((await instance.request('detail', { ...instance.input, snapshotId: first.snapshotId, entryRef: detailRow.detail.text.entryRef, field: 'text', offset: 5 })).error.code, 'invalid_request');
  assert.deepEqual(await readFile(file), before, 'inspection never writes the session');
  // Ordinary stable append preserves old branch/snapshot cursor identity.
  await appendFile(file, line(message('new', 'e1099', 'later stable append', 2000)));
  const appended = await instance.refresh();
  assert.equal(appended.snapshotId, first.snapshotId);
  assert.equal((await instance.page({ before: first.nextCursor })).items.at(-1).key, older.items.at(-1).key);
  // A different branch resets instead of mixing abandoned rows.
  await appendFile(file, line(message('branch', 'e0', 'current branch', 3000)));
  const branch = await instance.refresh();
  assert.notEqual(branch.snapshotId, first.snapshotId);
  assert.match(branch.items.at(-1).text, /current branch/);
  assert.equal(branch.items.at(-1).truncated, false, 'a complete short message is not reported as truncated');
  assert.equal((await instance.request('page', { ...instance.input, before: first.nextCursor })).error.code, 'cursor_reset');
  // A trailing unknown record cannot silently promote an older valid branch.
  await appendFile(file, '{partial');
  const partial = await instance.refresh();
  assert.equal(partial.historyPartial, true); assert.equal(partial.items.length, 0); assert.match(partial.historyGap, /Incomplete/);
  await instance.request('unwatch', { watchToken: instance.input.watchToken });
  assert.equal((await instance.request('watch', competing)).ok, true);
  await instance.request('unwatch', { watchToken: instance.input.watchToken });
  assert.equal((await instance.request('page', competing)).ok, true, 'old token cannot clear newer watch');
  assert.equal((await instance.request('page', { ...competing, path: '/not-allowed' })).error.code, 'invalid_request');
  assert.equal((await instance.request('list', {}, { sessionId: randomUUID() })).error.code, 'stale_session');
  assert.equal((await instance.request('list', { cursor: 'x'.repeat(140000) })).error.code, 'payload_too_large');

  const gapsChild = randomUUID(), gapsFile = join(scratch, 'gaps.jsonl');
  await writeFile(gapsFile, header(gapsChild) + line(message('a', null, 'verified')) + JSON.stringify({ data: 'x'.repeat(1024 * 1024 + 10), id: 'opaque', parentId: 'a', type: 'custom' }) + '\n' + line(message('b', 'opaque', 'verified recent segment')));
  const gaps = await owner(gapsFile, gapsChild);
  const gapPage = await gaps.refresh();
  assert.equal(gapPage.historyPartial, true); assert.match(gapPage.historyGap, /Missing parent/); assert.equal(gapPage.items.length, 2);
  assert.match(gapPage.items[1].text, /verified recent/);
  assert.equal((await gaps.request('detail', { ...gaps.input, snapshotId: gapPage.snapshotId, entryRef: gapPage.items[0].detail.text.entryRef, field: 'text' })).error.code, 'entry_too_large_for_detail');
  // Details are codepoint aligned, chunked by escaped DTO bytes and entry identity checked on reread.
  const unicodeChild = randomUUID(), unicodeFile = join(scratch, 'unicode.jsonl');
  await writeFile(unicodeFile, header(unicodeChild) + line(message('u', null, ('界\\"\n').repeat(30000))));
  const unicode = await owner(unicodeFile, unicodeChild);
  const unicodePage = await unicode.refresh();
  assert.equal(unicodePage.items[0].truncated, true);
  const detailInput = { ...unicode.input, snapshotId: unicodePage.snapshotId, entryRef: unicodePage.items[0].detail.text.entryRef, field: 'text' };
  let offset = 0, assembled = '';
  do {
    const result = await unicode.request('detail', { ...detailInput, offset }); assert.equal(result.ok, true);
    assert(Buffer.byteLength(JSON.stringify(result.result)) <= 128 * 1024);
    assert(!result.result.text.includes('\ufffd'));
    assembled += result.result.text; offset = result.result.nextOffset;
  } while (offset !== null);
  assert.equal(assembled, ('界\\"\n').repeat(30000));
  await writeFile(unicodeFile, header(unicodeChild) + line(message('u', null, 'replacement')));
  assert.equal((await unicode.request('detail', detailInput)).error.code, 'cursor_reset');
  for (const [name, body, code] of [
    ['wrong', header(randomUUID()) + line(message('a', null, 'wrong identity')), 'inspection_unavailable'],
    ['old-format', header('format', 2), 'inspection_unavailable'],
    ['missing', undefined, undefined],
  ]) {
    const file = join(scratch, `${name}.jsonl`); if (body) await writeFile(file, body);
    const owned = await owner(file, name === 'old-format' ? 'format' : randomUUID());
    await owned.request('watch', owned.input);
    const response = await owned.request('page', owned.input);
    if (code) assert.equal(response.error.code, code); else { assert.equal(response.ok, true); assert.equal(response.result.historyPartial, true); }
  }
  // Sparse >64MiB file: only bounded tail read, and no guessed older branch.
  const tailId = randomUUID(), tailFile = join(scratch, 'tail.jsonl');
  const handle = await open(tailFile, 'w');
  await handle.write(header(tailId), 0, 'utf8');
  await handle.write('\n' + line(message('tail', 'outside-window', 'bounded tail')), 65 * 1024 * 1024, 'utf8'); await handle.close();
  const tail = await owner(tailFile, tailId);
  const tailPage = await tail.refresh();
  assert.equal(tailPage.historyPartial, true); assert.equal(tailPage.items.length, 1); assert.match(tailPage.items[0].text, /bounded tail/);

  // Real file changes between first read and final fstat, not a mocked metadata decision.
  for (const mode of ['same-size-rewrite', 'larger-rewrite', 'path-replacement']) {
    const id = randomUUID(), file = join(scratch, `${mode}.jsonl`);
    const initial = header(id) + line(message('stable', null, 'initial', 1)) + line(message('stable2', 'stable', 'second', 2));
    await writeFile(file, initial);
    const originalOpen = fs.open;
    let changed = false, enabled = false;
    fs.open = async (...args) => {
      const handle = await originalOpen(...args);
      if (args[0] === file && args[1] === 'r') {
        const originalRead = handle.read.bind(handle);
        handle.read = async (...readArgs) => {
          const result = await originalRead(...readArgs);
          if (!changed && enabled) {
            changed = true;
            const replacement = mode === 'same-size-rewrite' ? initial.replace('initial', 'changed') : initial + line(message('later', 'stable2', 'appended or rewritten', 3));
            if (mode === 'path-replacement') { const next = `${file}.new`; await writeFile(next, replacement); await rename(next, file); }
            else await writeFile(file, replacement);
          }
          return result;
        };
      }
      return handle;
    };
    syncBuiltinESMExports(); clearExtensionCache();
    try {
      const changing = await owner(file, id);
      await changing.refresh();
      const stable = await changing.page({ limit: 1 });
      assert(stable.nextCursor);
      enabled = true;
      const page = await changing.refresh();
      assert.equal(changed, true, mode);
      assert.equal(page.historyPartial, true, mode); assert.equal(page.items.length, 0, mode); assert.match(page.historyGap, /changed while scanning/);
      assert.equal(page.snapshotId, stable.snapshotId, 'temporary instability does not fabricate a branch reset');
      assert.equal((await changing.request('page', { ...changing.input, before: stable.nextCursor })).error.code, 'inspection_unavailable');
      const recovered = await changing.refresh();
      if (mode === 'same-size-rewrite') assert.notEqual(recovered.snapshotId, stable.snapshotId);
      else { assert.equal(recovered.snapshotId, stable.snapshotId); assert.equal((await changing.request('page', { ...changing.input, before: stable.nextCursor })).ok, true); }
    } finally { fs.open = originalOpen; syncBuiltinESMExports(); clearExtensionCache(); }
  }
  const descriptorChild = randomUUID(), descriptorFile = join(scratch, 'descriptor-count.jsonl');
  await writeFile(descriptorFile, header(descriptorChild) + Array.from({ length: 10010 }, (_, i) => line(message(`d${i}`, i ? `d${i - 1}` : null, '', i + 1))).join(''));
  const retained = await owner(descriptorFile, descriptorChild);
  const retainedPage = await retained.refresh();
  assert.equal(retainedPage.historyPartial, true); assert.match(retainedPage.historyGap, /Missing parent|retention/); assert.equal(retainedPage.items.length, 50);

  const descriptorBytesChild = randomUUID(), descriptorBytesFile = join(scratch, 'descriptor-bytes.jsonl');
  const descriptorId = i => `long-${i}-`.padEnd(256, 'x');
  await writeFile(descriptorBytesFile, header(descriptorBytesChild) + Array.from({ length: 6000 }, (_, i) => line(message(descriptorId(i), i ? descriptorId(i - 1) : null, '', i + 1))).join(''));
  const byteRetained = await owner(descriptorBytesFile, descriptorBytesChild);
  assert.equal((await byteRetained.refresh()).historyPartial, true, 'independent 4MiB descriptor-data cap applies below 10k count');

  // Exact startup marker removal uses the same Pi resolver on both paths; schema and unrelated same-basename resources stay.
  const fixture = join(scratch, 'capture.ts');
  await writeFile(fixture, `import { captureStartup } from ${JSON.stringify(join(directory, '../startup.ts'))}; export default function(pi) { pi.registerCommand('capture', { handler: async () => { globalThis.__oragamaStartup = await captureStartup(); } }); }`);
  const marked = join(scratch, 'host/herdr-chat-native.ts'), unrelated = join(scratch, 'user/herdr-chat-native.ts');
  process.argv.splice(2, process.argv.length, '--extension', marked, '--extension', unrelated, '--no-skills');
  process.env.HERDR_CHAT_NATIVE_EXTENSION = marked;
  const capture = await loadExtensions([fixture], scratch, createEventBus(), createExtensionRuntime());
  assert.deepEqual(capture.errors, []);
  await capture.extensions[0].commands.get('capture').handler('', {});
  assert.deepEqual(globalThis.__oragamaStartup, { version: 2, resourceArgs: ['--no-skills', '--extension', unrelated] });
  process.env.HERDR_CHAT_HOST = '0';
  await capture.extensions[0].commands.get('capture').handler('', {});
  assert.deepEqual(globalThis.__oragamaStartup, { version: 2, resourceArgs: ['--no-skills', '--extension', marked, '--extension', unrelated] });
  process.env.HERDR_CHAT_HOST = '1';
  delete globalThis.__oragamaStartup;
  console.log('PASS: native owner lease/page/detail, real >16M history files, branch/cursor/gaps, UTF-8/detail budgets, tail/header limits and exact startup marker. No model/services/child history RPC.');
} finally {
  for (const instance of instances) await instance.emit('session_shutdown');
  process.argv.splice(0, process.argv.length, ...originalArgs);
  for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
  Object.assign(process.env, originalEnv);
  await rm(scratch, { recursive: true, force: true });
}
