import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tmpdir } from "node:os";

const scratch = await mkdtemp(join(tmpdir(), "pi-session-test-"));
const root = process.env.PI_TEST_PACKAGE_ROOT ?? join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "@earendil-works/pi-coding-agent");
const { loadExtensions, createExtensionRuntime } = await import(pathToFileURL(join(root, "dist/core/extensions/loader.js")));
const source = dirname(dirname(fileURLToPath(import.meta.url)));
const oldEnv = { ...process.env };
const bin = join(scratch, "bin"), home = join(scratch, "home"), app = join(scratch, "app"), cwd = join(scratch, "cwd");
const fixture = join(scratch, "fixture.json"), log = join(scratch, "argv.jsonl");
const read = path => readFile(path, "utf8");
const save = (path, v) => writeFile(path, JSON.stringify(v));
let tools, transportPaths = new Set();
try {
  for (const path of [bin, home, cwd, join(app, "mods/chat"), join(app, "data/herdr-chat/chats")]) await mkdir(path, { recursive: true });
  const script = `#!${process.execPath}
import fs from 'node:fs';
import path from 'node:path';
const fixture=${JSON.stringify(fixture)}, log=${JSON.stringify(log)}, app=${JSON.stringify(app)}, cwd=${JSON.stringify(cwd)};
const args=process.argv.slice(2), command=path.basename(process.argv[1]);
const load=()=>JSON.parse(fs.readFileSync(fixture,'utf8'));
const save=v=>fs.writeFileSync(fixture,JSON.stringify(v));
const out=v=>process.stdout.write(JSON.stringify(v)+'\\n');
const get=k=>args[args.indexOf(k)+1];
fs.appendFileSync(log,JSON.stringify({command,args,invoked:process.argv[1],node:process.env.HERDR_CHAT_NODE,hc:process.env.HERDR_CHAT_HC,pid:process.pid})+'\\n');
const installed=()=>JSON.parse(fs.readFileSync(path.join(app,'mods/chat/config.json'),'utf8'));
const core=v=>{
 const cfg=installed(),main=path.join(path.dirname(path.dirname(cfg.host)),'host/main.ts');
 return {address:'tnew',pid:v.mode==='pidMismatch'?999:777,state:'live',parent:v.mode==='dependent'?'tcaller':null,die_with_parent:v.mode==='dependent',foreground:{pid:777,argv:v.mode==='foregroundShell'?['/bin/zsh','-l']:[cfg.node,main,'serve','--chat',v.chat]},argv:v.mode==='shell'?['/bin/zsh','-l']:['/usr/bin/env','HERDR_CHAT_NODE='+cfg.node,cfg.host,'serve','--chat',v.chat],labels:{'herdr-chat.chat':v.chat,'herdr-chat.role':'host',...(v.placed?{'herdr.tab':v.mode==='wrongTab'?'wrong':v.tab,'herdr.space':'caller-space'}:{})},status:{state:v.mode==='dialog'?'blocked':'idle'}};
};
const snapshot=v=>({state:{phase:v.mode==='dialog'?'starting':v.mode==='earlyIdle'?'starting':'idle',cwd,provider:'pi',sessionFile:v.mode==='reuse'?'/caller.jsonl':'/not-yet-created.jsonl',sessionName:v.sessionName??null,model:v.model??{provider:'native',id:'default'},thinking:v.thinking??'medium',capabilities:{thinkingLevels:['off','low','medium','high']},error:null,dialog:v.mode==='dialog'?{method:'confirm',message:'secret dialog'}:null,dialogsPending:0,historyPending:v.mode==='history',editorText:v.mode==='draft'?'personal draft':null,queue:{steering:v.mode==='queue'?['private']:[],followUp:[]}},items:[{kind:'notice',level:'info',text:'SECRET startup notice'},...(v.mode==='priorWork'?[{kind:'assistant',text:'SECRET prior work'}]:[]),...(v.notice?[{kind:'notice',level:'info',text:'SECRET unrelated notice'}]:[]),...(v.sent&&v.echo?[{kind:'user',source:v.mode==='wrongSource'?'local':'external',text:v.sent}]:[]),...(v.mode==='rejection'&&v.sent?[{kind:'notice',level:'error',text:'SECRET send rejected'}]:[])],hasOlder:v.mode==='older'});
if(command==='herdr-app'){
 const v=load();
 if(args[0]==='ls'){
  const caller={id:'caller-space',...(v.mode==='remote'?{machine:'remote'}:{}),tabs:[{id:'caller-tab',name:'caller',terminals:[{pane:'pcaller',terminal:'tcaller'},...(v.mode==='ambiguous'?[{pane:'pduplicate',terminal:'tcaller'}]:[])]},...(v.chat?[{id:v.tab,name:v.name,terminals:v.placed?[{pane:'phidden',terminal:'tnew'}]:[]}]:[])]};
  out({spaces:[{id:'focused-space',tabs:[]},caller]});
 } else if(args[0]==='do'&&args[1]==='tab.new'){
  v.chat=JSON.parse(get('--props')).chat;v.name=get('--name');v.tab='newtab';v.pane='newpane';v.placed=v.mode!=='delayed';v.visible=v.mode!=='delayed';v.docStage=v.mode==='docDelayed'?0:2;save(v);
  fs.writeFileSync(path.join(app,'data/herdr-chat/chats',v.chat+'.json'),JSON.stringify({chat:v.chat,terminal:'tnew',pid:777,token:'SECRET_REGISTRY_TOKEN'}));
  if(v.mode==='lostReceipt'){process.stderr.write('SECRET raw creation error');process.exit(2);}
  out({space:'caller-space',tab:v.tab,pane:v.pane});
 }
} else if(command==='hc'){
 let v=load();
 if(args[0]==='events'){
  out({snapshot:[]});
  let delayed;
  const watcher=fs.watch(fixture,()=>{out({event:'fixture-change'});const s=load();if(s.chat&&s.mode==='disconnect')process.exit(2);if(s.chat&&!delayed){if(s.mode==='delayed'&&!s.placed)delayed=setTimeout(()=>{const n=load();if(!n.visible)n.visible=true;else n.placed=true;delayed=undefined;save(n)},30);if(s.mode==='docDelayed'&&s.docStage<2)delayed=setTimeout(()=>{const n=load();n.docStage++;delayed=undefined;save(n)},250)}});
  process.on('SIGTERM',()=>{watcher.close();clearTimeout(delayed);fs.appendFileSync(log,JSON.stringify({observerClosed:process.pid})+'\\n');process.exit(0)});
 } else if(args[0]==='connect'){
  let text='';for await(const chunk of process.stdin)text+=chunk;
  const frames=text.trim().split('\\n').map(line=>JSON.parse(line));
  const expected=[{jsonrpc:'2.0',id:1,method:'hello',params:{generation:1}},{jsonrpc:'2.0',id:2,method:'doc.get',params:{name:'herdr-app'}}];
  if(JSON.stringify(frames)!==JSON.stringify(expected)){process.stderr.write('SECRET invalid public document request');process.exit(99)}
  v=load();fs.appendFileSync(log,JSON.stringify({frames,docStage:v.docStage})+'\\n');
  const mod={id:v.mode==='docWrongPane'?'otherpane':v.pane,content:{mod:'chat',props:{chat:v.mode==='docWrongChat'?'otherchat':v.chat,cwd,provider:'pi',privateFixture:'SECRET_LAYOUT_SOURCE'}}};
  const root={id:'root-container',children:[...(v.docStage===2?[{id:'nested-container',children:[mod]}]:[]),{id:'phidden',hidden:true,content:{terminal:'tnew'}}]};
  const value={spaces:[{id:v.mode==='docWrongSpace'?'other-space':'caller-space',tabs:v.docStage===0?[]:[{id:v.mode==='docWrongTab'?'other-tab':v.tab,root}]}]};
  out({jsonrpc:'2.0',id:1,result:{generation:1}});out({jsonrpc:'2.0',id:2,result:{value,version:1}});
 } else if(args[0]==='get')out(args.at(-1)==='tcaller'?{address:'tcaller',pid:123,state:'live',labels:{'herdr.space':v.mode==='callerMismatch'?'other':'caller-space'}}:core(v));
 else if(args[0]==='ls'){
  const labels=args.flatMap((a,i)=>a==='--label'?[args[i+1]]:[]);
  const host=core(v),candidates=v.chat&&v.visible?[host,{...host,address:'totherchat',labels:{'herdr-chat.chat':'other-chat','herdr-chat.role':'host'}},{...host,address:'totherrole',labels:{'herdr-chat.chat':v.chat,'herdr-chat.role':'worker'}},...(v.mode==='duplicateHost'?[{...host,address:'tduplicate'}]:[])]:[];
  const matches=candidates.filter(t=>labels.every(label=>{const eq=label.indexOf('=');return t.labels[label.slice(0,eq)]===label.slice(eq+1)}));
  out({terminals:matches.map(t=>({address:t.address,agent:'pi',cwd,state:t.state,status:t.status.state,turn:0,where:'fixture'}))});
 }
 else if(args[0]==='send'){
  v.sent=args.at(-1);v.echo=!['noecho','unknownsend','wrongSource'].includes(v.mode);if(v.mode==='noticeFirst'){v.echo=false;v.notice=true;}save(v);
  if(v.mode==='unknownsend'){process.stderr.write('SECRET raw send error');process.exit(2)}
  out({sent:true});
 }
} else if(command==='herdr-chat-host'){
 let v=load();
 if(args[0]==='build')out({version:'1.0',build:'fixture-build'});
 else if(args[0]==='--help')process.stdout.write('herdr-chat-host inspect --wait --timeout op build');
 else if(args[0]==='op'){
  const i=args.findIndex(x=>x.startsWith('set_')),name=args[i],data=JSON.parse(args[i+1]);
  if(name==='set_model'){if(data.model==='unknown/nope'){process.stderr.write('SECRET unsupported model');process.exit(2)}const slash=data.model.indexOf('/');v.model={provider:data.model.slice(0,slash),id:data.model.slice(slash+1)}}
  if(name==='set_thinking')v.thinking=data.level;
  if(name==='set_name'){v.sessionName=data.name;v.name=data.name}
  save(v);out({});
 } else if(args[0]==='inspect'){
  const wait=args.includes('--wait')?get('--wait'):'';
  const enough=()=>{v=load();return !wait||(wait==='phase!=starting'?snapshot(v).state.phase!=='starting':snapshot(v).items.length>=Number(wait.split('>=')[1]))};
  if(v.mode==='noticeFirst'&&v.sent&&!v.echo&&wait==='items>=3'){v.echo=true;save(v)}
  if(enough())out(snapshot(v));
  else if(['noecho','wrongSource','unknownsend'].includes(v.mode)&&v.sent){out(snapshot(v));process.exitCode=2;}
  else {
   const watcher=fs.watch(fixture,()=>{if(enough()){clearTimeout(timer);watcher.close();out(snapshot(v))}});
   const timer=setTimeout(()=>{watcher.close();out(snapshot(load()));process.exitCode=2;},Number(get('--timeout'))*1000);
  }
 }
} else {process.stderr.write('Unexpected fixture command');process.exitCode=99}
`;
  for (const name of ["hc", "herdr-app", "herdr-chat-host"]) { await writeFile(join(bin, name), script); await chmod(join(bin, name), 0o755); }
  // Config validation follows the real stock package's declared bin. Only the
  // external native host/Core/app are synthetic; no provider is invoked.
  const pkg = JSON.parse(await read(join(root, "package.json")));
  const config = { host: join(bin, "herdr-chat-host"), node: process.execPath, hc: join(bin, "hc"), pi: join(root, pkg.bin.pi) };
  process.env.HOME = home; process.env.HERDR_APP_HOME = app; process.env.HC_TERMINAL_ID = "tcaller";
  process.env.PATH = `${bin}:/usr/bin:/bin`;
  process.env.PI_CODING_AGENT_DIR = join(scratch, "agent");
  await save(fixture, {});
  const loaded = await loadExtensions([join(source, "index.ts")], cwd, undefined, createExtensionRuntime());
  assert.deepEqual(loaded.errors, []);
  assert.deepEqual(await readdir(bin), ["hc", "herdr-app", "herdr-chat-host"]);
  await assert.rejects(readFile(log), { code: "ENOENT" }, "discovery has no CLI effects/config dependency");
  tools = loaded.extensions[0].tools;
  assert.deepEqual([...tools.keys()], ["pi_session_start"]);
  const definition = tools.get("pi_session_start").definition;
  assert.equal(definition.executionMode, "sequential");
  assert.equal(definition.parameters.additionalProperties, false);
  assert.equal(definition.parameters.properties.context.additionalProperties, false);
  assert.ok(definition.outputSchema);
  assert.equal(loaded.extensions[0].handlers.get("session_shutdown"), undefined, "no parent-shutdown native cleanup");
  const ctx = { cwd, sessionManager: { getSessionFile: () => "/caller.jsonl" } };
  const calls = async () => (await read(log)).split("\n").filter(Boolean).map(JSON.parse);
  const reset = async (mode = "ready", settings, overrides = {}) => {
    await save(fixture, { mode }); await writeFile(log, "");
    await save(join(app, "mods/chat/config.json"), { ...config, ...overrides });
    if (settings === undefined) await rm(join(app, "data/herdr-chat/settings.json"), { force: true });
    else await save(join(app, "data/herdr-chat/settings.json"), settings);
  };
  const invoke = async (params = {}, signal) => {
    const v = await definition.execute("test", params, signal, undefined, ctx);
    assert.deepEqual(v.details, v.structuredContent);
    assert.equal(v.isError, v.details.status !== "ready");
    assert.doesNotMatch(JSON.stringify(v), /SECRET/);
    if (v.details.handoffPath) transportPaths.add(dirname(v.details.handoffPath));
    return v.details;
  };
  const creations = rows => rows.filter(v => v.command === "herdr-app" && v.args[1] === "tab.new");
  const sends = rows => rows.filter(v => v.command === "hc" && v.args[0] === "send");
  const operations = rows => rows.filter(v => v.command === "herdr-chat-host" && v.args[0] === "op");

  // Caller-driven foreground placement, normal defaults, no bare transport/send.
  await reset(); let r = await invoke();
  assert.equal(r.status, "ready"); assert.equal(r.creation, "yes"); assert.equal(r.spaceId, "caller-space"); assert.equal(r.hostTerminal, "tnew"); assert.equal(r.sessionFile, "/not-yet-created.jsonl");
  assert.equal(r.handoffPath, undefined); assert.equal(r.handoffRead, "not_requested");
  let rows = await calls(); assert.equal(creations(rows).length, 1); assert.equal(sends(rows).length, 0); assert.equal(operations(rows).length, 0);
  const create = creations(rows)[0].args;
  assert.equal(create[create.indexOf("--name") + 1], "pi"); assert.equal(create[create.indexOf("--focus") + 1], "true");
  assert.deepEqual(JSON.parse(create[create.indexOf("--props") + 1]), { chat: r.attemptId, provider: "pi", cwd });
  assert.ok(rows.filter(v => v.command === "herdr-chat-host").every(v => v.node === process.execPath && v.hc === config.hc));
  const observers = rows.filter(v => v.command === "hc" && v.args[0] === "events");
  assert.equal(observers.length, 1);
  assert.ok(rows.some(v => v.observerClosed === observers[0].pid), "local observer released before returning");
  assert.ok(rows.some(v => v.frames?.[1]?.method === "doc.get"), "mod pane is verified through the public layout document, not terminal-only ls");
  const listings = rows.filter(v => v.command === "hc" && v.args[0] === "ls");
  assert.ok(listings.length > 0);
  assert.ok(listings.every(v => {
    const labels = v.args.flatMap((arg, i) => arg === "--label" ? [v.args[i + 1]] : []);
    return labels.includes(`herdr-chat.chat=${r.attemptId}`) && labels.includes("herdr-chat.role=host");
  }), "both server-side filters exclude unrelated chats and non-host roles from compact summaries");
  assert.ok(rows.some(v => v.command === "hc" && v.args[0] === "get" && v.args.at(-1) === "tnew"), "full host metadata is obtained separately");
  console.log("PASS: actual Pi loader, inert discovery, one sequential launch, caller-space placement, public mod-document verification and bare defaults.");
  console.log("PASS: compact Core list summaries use exact server-side chat/host filters, then get full metadata.");

  // Native install paths can pass through `current` and executable symlinks.
  // Resolving hc would invoke the fixture under native-core, an invalid CLI name.
  const release = join(scratch, "release"), current = join(scratch, "current"), links = join(scratch, "links");
  await mkdir(join(release, "bin"), { recursive: true }); await mkdir(links);
  await writeFile(join(release, "bin/herdr-chat-host"), script); await chmod(join(release, "bin/herdr-chat-host"), 0o755);
  await symlink(release, current);
  await writeFile(join(links, "native-core"), script); await chmod(join(links, "native-core"), 0o755);
  await symlink(join(links, "native-core"), join(links, "hc"));
  await symlink(process.execPath, join(links, "node")); await symlink(config.pi, join(links, "pi"));
  const linked = { host: join(current, "bin/herdr-chat-host"), node: join(links, "node"), hc: join(links, "hc"), pi: join(links, "pi") };
  assert.notEqual(await realpath(linked.hc), linked.hc); assert.equal(await realpath(linked.pi), await realpath(config.pi));
  await reset("ready", undefined, linked);
  r = await invoke({ name: "linked session", task: "Read the alias fixture only.", permissions: "Read only." }); assert.equal(r.status, "ready");
  rows = await calls();
  assert.ok(rows.filter(v => v.command === "herdr-chat-host").every(v => v.invoked === linked.host && v.node === linked.node && v.hc === linked.hc));
  assert.ok(rows.filter(v => v.command === "hc").every(v => v.invoked === linked.hc));
  assert.equal(sends(rows).length, 1); assert.equal(creations(rows).length, 1);
  console.log("PASS: symlinked host directory/node/hc preserve configured spellings, hc CLI name and stock-Pi canonical binary validation.");

  const task = `LONG_PRIVATE_TASK_🧪_\n$(touch /tmp/not-executed); 'quotes' --resume @file\n`.repeat(6000);
  await reset("noticeFirst");
  r = await invoke({ cwd: `@${cwd}`, name: "pi", model: "provider/model-id", thinking: "high", task, permissions: "Read and edit only; no providers, sessions or publication.", context: { projectId: "a0141d6b-1953-438a-b478-b054244fe8f2", sources: ["Plan artifact pinned version: evidence only"] } });
  assert.equal(r.status, "ready"); assert.equal(r.instructionDelivery, "observed"); assert.equal(r.handoffRead, "unverified"); assert.equal(r.contextConfirmation, "unverified"); assert.equal(r.handoffRetained, true);
  const body = await read(r.handoffPath); assert.ok(body.includes(`## Requested task (verbatim)\n${task}\n\n## Saved grounding`));
  assert.match(body, /Current permissions \(not a new grant\)/); assert.match(body, /stop\/report a different attachment/);
  assert.equal((await stat(r.handoffPath)).mode & 0o777, 0o600); assert.equal((await stat(dirname(r.handoffPath))).mode & 0o777, 0o700);
  rows = await calls(); assert.equal(creations(rows).length, 1); assert.equal(sends(rows).length, 1);
  assert.doesNotMatch(JSON.stringify(rows), /LONG_PRIVATE_TASK|not-executed/); assert.doesNotMatch(JSON.stringify(r), /LONG_PRIVATE_TASK/);
  const short = sends(rows)[0].args.at(-1); assert.ok(short.length < 512); assert.match(short, /^Read the COMPLETE file \/tmp\/pi-session-/);
  assert.deepEqual(operations(rows).map(v => v.args.find(a => a.startsWith("set_"))), ["set_model", "set_thinking", "set_name"]);
  assert.ok(rows.some(v => v.command === "herdr-chat-host" && v.args.includes("items>=3")), "notice-before-user advances the minimum count without resend");
  assert.ok(rows.filter(v => v.command === "herdr-chat-host" && ["inspect", "op"].includes(v.args[0])).every(v => v.args[v.args.indexOf("--state-dir") + 1] === join(app, "data/herdr-chat")));
  console.log("PASS: large verbatim private transport, task absent from all captured argv/results, exact choices and one short send with notice-before-user observation.");

  for (const name of ["  useful name  ", "A long explicit Unicode 名称 that exceeds thirty two characters"]) {
    await reset(); r = await invoke({ name }); assert.equal(r.status, "ready");
    rows = await calls(); assert.equal(JSON.parse(operations(rows)[0].args.at(-1)).name, name.trim());
  }
  await reset("delayed"); r = await invoke(); assert.equal(r.status, "ready"); assert.equal(creations(await calls()).length, 1);
  await reset("docDelayed"); r = await invoke({ name: "published later" }); assert.equal(r.status, "ready");
  rows = await calls(); assert.equal(creations(rows).length, 1);
  assert.ok(rows.some(v => v.docStage === 0) && rows.some(v => v.docStage === 1) && rows.some(v => v.docStage === 2), "wait for both missing tab and missing mod-node publication through the one document observer");
  assert.equal(rows.filter(v => v.command === "hc" && v.args[0] === "events").length, 1);
  for (const mode of ["docWrongSpace", "docWrongTab", "docWrongPane", "docWrongChat"]) {
    await reset(mode); r = await invoke({ task: "Do not send into a mismatched mod.", permissions: "Read only." });
    assert.equal(r.status, "blocked"); assert.equal(r.stage, "host_discovery"); assert.equal(r.creation, "yes"); assert.equal(r.handoffRetained, true);
    rows = await calls(); assert.equal(creations(rows).length, 1); assert.equal(sends(rows).length, 0); assert.equal(operations(rows).length, 0);
    assert.ok(!rows.some(v => v.command === "hc" && ["kill", "rm", "keep", "keys"].includes(v.args[0])));
  }
  console.log("PASS: terminal-only ls, delayed public document tab/mod publication and decisive document placement/identity mismatches.");
  await reset("dialog"); const started = Date.now(); r = await invoke({ task: "do not send", permissions: "read only" }); assert.equal(r.status, "blocked"); assert.equal(r.stage, "backend_readiness"); assert.ok(Date.now() - started < 5000); assert.equal(sends(await calls()).length, 0);
  console.log("PASS: explicit/long names verify an already-matching layout, delayed hidden placement and phase-starting Core-blocked dialog.");

  for (const input of [{ task: " " }, { task: "work" }, { permissions: "read" }, { context: { projectId: "bad" } }, { name: "\nname" }, { model: "no-provider" }, { thinking: " " }, { cwd: "relative" }, { resume: true }, { task: "work", permissions: "read", context: { projectId: "a0141d6b-1953-438a-b478-b054244fe8f2", sources: ["body\nnot a ref"] } }, { task: "work", permissions: "read", context: { projectId: "a0141d6b-1953-438a-b478-b054244fe8f2", sources: Array(33).fill("ref") } }]) {
    await reset(); r = await invoke(input); assert.equal(r.creation, "no"); assert.equal(creations(await calls()).length, 0); assert.equal(r.handoffPath, undefined);
  }
  for (const [settings, overrides] of [[{ env: { PI_CODING_AGENT_DIR: "/unwanted" } }, {}], [{ pi: { env: { PI_CODING_AGENT_DIR: "/unwanted" } } }, {}], [undefined, { pi: null }], [undefined, { pi: "pi" }], [undefined, { pi: process.execPath }], [{ pi: { args: ["--resume"] } }, {}], [{ pi: { args: ["--approve"] } }, {}], [{ pi: { args: ["@secret"] } }, {}], [{ pi: { args: ["startup prompt"] } }, {}], [{ pi: { args: ["--model"] } }, {}], [{ pi: { args: ["--unknown", "x"] } }, {}], [{ pi: { args: ["--thinking", "nope"] } }, {}], [{ pi: { args: ["--provider", "--resume"] } }, {}]]) {
    await reset("ready", settings, overrides); r = await invoke({ task: "work", permissions: "read" }); assert.equal(r.creation, "no"); assert.equal(creations(await calls()).length, 0); assert.equal(r.handoffPath, undefined);
  }
  await reset("ready", { env: { PRIVATE: "SECRET_ENV" }, pi: { args: ["--offline", "--thinking", "high", "--extension", "builtin:mcp"], env: { PRIVATE: "SECRET_PI_ENV" } } });
  r = await invoke(); assert.equal(r.status, "ready"); assert.doesNotMatch(JSON.stringify(await calls()), /SECRET/);
  for (const mode of ["remote", "ambiguous", "callerMismatch"]) { await reset(mode); r = await invoke(); assert.equal(r.creation, "no"); assert.equal(creations(await calls()).length, 0); }
  await reset(); delete process.env.HC_TERMINAL_ID; r = await invoke(); assert.equal(r.creation, "no"); process.env.HC_TERMINAL_ID = "tcaller";
  console.log("PASS: strict input, native settings/stock command/public-parser freshness and local caller validation before creation/transport.");

  for (const mode of ["duplicateHost", "shell", "foregroundShell", "dependent", "pidMismatch", "wrongTab", "reuse", "history", "draft", "queue", "priorWork", "older"]) {
    await reset(mode); r = await invoke({ task: "private work", permissions: "read only" });
    assert.equal(r.status, "blocked", mode); assert.equal(r.creation, "yes"); assert.equal(sends(await calls()).length, 0); assert.equal(operations(await calls()).length, 0); assert.equal(r.handoffRetained, true);
  }
  for (const choices of [{ thinking: "xhigh" }, { model: "unknown/nope" }]) { await reset(); r = await invoke({ ...choices, task: "work", permissions: "read" }); assert.notEqual(r.status, "ready"); assert.equal(sends(await calls()).length, 0); }
  console.log("PASS: recovered shells, identity/placement mismatch, reused caller session, prior/pending work and unsupported explicit choices never send.");

  for (const mode of ["lostReceipt", "disconnect", "noecho", "unknownsend", "wrongSource", "rejection"]) {
    await reset(mode); r = await invoke({ task: "private work", permissions: "read only" });
    assert.notEqual(r.status, "ready", mode); assert.equal(r.handoffRetained, true); assert.ok(await read(r.handoffPath));
    rows = await calls(); assert.equal(creations(rows).length, 1); assert.ok(sends(rows).length <= 1); assert.equal(r.instructionDelivery === "observed", false);
  }
  await reset(); const beforeAbort = new AbortController(); beforeAbort.abort(); r = await invoke({ task: "work", permissions: "read" }, beforeAbort.signal); assert.equal(r.creation, "no");
  await reset("earlyIdle");
  const controller = new AbortController();
  const pending = invoke({ task: "work", permissions: "read" }, controller.signal);
  // Fixture state changes, not a timing assumption, trigger cancellation after dispatch.
  const fs = await import("node:fs");
  const watcher = fs.watch(fixture, () => { const v = JSON.parse(fs.readFileSync(fixture)); if (v.chat) controller.abort(); });
  r = await pending; watcher.close(); assert.notEqual(r.creation, "no"); assert.equal(r.handoffRetained, true); assert.equal(sends(await calls()).length, 0);
  rows = await calls(); assert.ok(!rows.some(v => v.command === "hc" && ["kill", "rm", "keep", "keys"].includes(v.args[0])));
  console.log("PASS: lost receipts/no echo/unknown send/rejection and cancellation retain partial IDs/transport, without retries or native cleanup.");

  const skill = await read(join(source, "../../../core/skills/pi-session/SKILL.md"));
  const normal = skill.split("## Normal tool path")[1].split("## Conditional manual routes")[0];
  assert.match(normal, /Do not first read/); assert.match(normal, /current permissions/i); assert.match(normal, /possibly provisional/);
  const manual = await read(join(source, "../../../core/skills/pi-session/references/native-chat.md"));
  assert.match(manual, /SHORT plain instruction/); assert.doesNotMatch(manual, /send its contents, not/);
  assert.match(await read(join(source, "../../../core/skills/pi-session/references/tui.md")), /@/);
  console.log("PASS: tool-first source guidance, conditional manual routes and unchanged TUI file expansion (static checks, not model activation).");
  console.log(`PASS: offline pi_session_start suite; fixture evidence in ${scratch} (removed on success). No real Core/app/provider launched.`);
} finally {
  for (const key of Object.keys(process.env)) if (!(key in oldEnv)) delete process.env[key];
  Object.assign(process.env, oldEnv);
  for (const path of transportPaths) await rm(path, { recursive: true, force: true });
  await rm(scratch, { recursive: true, force: true });
}
