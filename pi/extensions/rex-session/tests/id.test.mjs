// Real command registration/handler; only Rex CLI and clipboard I/O are fixtures.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scratch = await mkdtemp(join(tmpdir(), 'rex-id-test-'));
const before = { ...process.env };
const source = join(dirname(dirname(fileURLToPath(import.meta.url))), 'index.ts');
const host = process.env.PI_TEST_PACKAGE_ROOT ?? join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), '@earendil-works/pi-coding-agent');
try {
  const fixture = join(scratch, 'extension');
  await mkdir(fixture);
  // Replace only the external clipboard import: never touch the user's clipboard.
  const code = await readFile(source, 'utf8');
  assert(code.includes('copyToClipboard, defineTool'));
  await writeFile(join(fixture, 'index.ts'), `import { copyToClipboard } from './clipboard.mjs';\n${code.replace('copyToClipboard, defineTool', 'defineTool')}`);
  await writeFile(join(fixture, 'clipboard.mjs'), `import { writeFile } from 'node:fs/promises';
export async function copyToClipboard(text) {
  if (process.env.TEST_CLIPBOARD_FAIL) throw new Error('Synthetic clipboard failure');
  await writeFile(process.env.TEST_CLIPBOARD_FILE, text);
}`);
  await symlink(join(dirname(source), 'runtime.ts'), join(fixture, 'runtime.ts'));
  await symlink(join(dirname(source), '../lib'), join(scratch, 'lib'));
  const id = 'block:01a218b7-6cf6-7d00-8c15-4fe71680017f';
  process.env.REX_BLOCK = id;
  process.env.TEST_CLIPBOARD_FILE = join(scratch, 'clipboard.txt');
  process.env.TEST_PI_PID = String(process.pid);
  process.env.PATH = `${scratch}:${process.env.PATH}`;
  await writeFile(join(scratch, 'rex'), `#!${process.execPath}
const args = process.argv.slice(2);
if (args.shift() !== '--autostart=false') throw Error('Do not start services');
let result;
if (args[0] === 'whoami') result = { endpoint: 'unix:///synthetic', host_id: 'local' };
else if (args[0] === 'block' && args[1] === 'inspect') result = { session_id: 'session:synthetic', block: { block_id: args[2], window_id: 'window:synthetic', host_id: 'local' } };
else if (args[0] === 'block' && args[1] === 'call' && args.at(-1) === 'process') result = { last_exit: null, child: { pid: Number(process.env.TEST_PI_PID) } };
else throw Error('Unexpected Rex effect');
console.log(JSON.stringify(result));
`, { mode: 0o700 });
  const { loadExtensions, createExtensionRuntime } = await import(pathToFileURL(join(host, 'dist/core/extensions/loader.js')));
  const loaded = await loadExtensions([join(fixture, 'index.ts')], scratch, undefined, createExtensionRuntime());
  assert.deepEqual(loaded.errors, []);
  const command = loaded.extensions[0].commands.get('rex-id');
  assert(command, '/rex-id is registered');
  const notifications = [];
  const ctx = { hasUI: true, ui: { notify: (message, level) => notifications.push({ message, level }) } };
  await command.handler('', ctx);
  assert.equal(await readFile(process.env.TEST_CLIPBOARD_FILE, 'utf8'), id, 'copy only the full pane ID');
  assert.equal(notifications.at(-1).level, 'info');
  assert.match(notifications.at(-1).message, /\(copied\)/);
  assert(notifications.at(-1).message.includes(`rex send -b ${id}`));
  assert(notifications.at(-1).message.includes(`rex send-key -b ${id} enter`));
  process.env.TEST_CLIPBOARD_FAIL = '1';
  await command.handler('', ctx);
  assert.equal(notifications.at(-1).level, 'warning');
  assert(notifications.at(-1).message.includes(id), 'ID stays visible when clipboard fails');
  assert.match(notifications.at(-1).message, /Clipboard failed/);
  delete process.env.TEST_CLIPBOARD_FAIL;
  await writeFile(process.env.TEST_CLIPBOARD_FILE, 'untouched');
  process.env.TEST_PI_PID = '99999999';
  await command.handler('', ctx);
  assert.match(notifications.at(-1).message, /Cannot verify this Pi pane/);
  delete process.env.REX_BLOCK;
  await command.handler('', ctx);
  assert.match(notifications.at(-1).message, /No Rex block ID/);
  assert.equal(await readFile(process.env.TEST_CLIPBOARD_FILE, 'utf8'), 'untouched');
  const count = notifications.length;
  await command.handler('', { ...ctx, hasUI: false });
  assert.equal(notifications.length, count);
  console.log('rex-id: full pane ID copy, send examples, clipboard fallback, stale/missing context and non-UI behavior passed (synthetic I/O only)');
} finally {
  for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key];
  Object.assign(process.env, before);
  await rm(scratch, { recursive: true, force: true });
}
