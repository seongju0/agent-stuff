import assert from "node:assert/strict";
import { APPS, atBash, bypassesGate, confirmText, extractOutput, filterNoise, nextName, promptNumber } from "../core.mjs";
import { looksMutating, withFlags } from "../guards.mjs";

assert.equal(nextName("staging", []), "stg-console-1");
assert.equal(nextName("production", ["prod-console-1", "prod-console-3", "stg-console-1"]), "prod-console-2");
assert.equal(APPS.production.app, "cartwheel-production");
assert.equal(promptNumber("foo\nstaging:001 > "), 1);
assert.equal(promptNumber("PRODUCTION:012 >\n\n"), 12);
assert.equal(promptNumber("staging:002*"), 2);
assert.equal(promptNumber("staging:001 > Client.count"), undefined);
assert.equal(promptNumber("=> 5"), undefined);
assert.ok(atBash("INFO\nroot@abc123:/app#"));
assert.ok(!atBash("root@abc123:/app# bin/rails console"));
const screen = ["WARN: session may be recorded", "staging:001 > p Client.count", "Error: connect ECONNREFUSED 127.0.0.1:8126", "42", "=> 42", "staging:002 >"].join("\n");
assert.equal(extractOutput(screen, 1), "42\n=> 42");
assert.equal(filterNoise("I, [2026-11-02T21:57:13.699239 #2]  INFO -- datadog: [datadog] CONFIG\nok"), "ok");
assert.equal(filterNoise(screen).includes("8126"), false);

for (const command of [
  "hc send stg-console-1 x", "hc --json keys prod-console-2 enter",
  "hc send t7 x", "hc send --force t7 x", "hc send --if idle t7 x", "hc put t7 file",
  "hc attach t7", "hc send alias x", "hc keys enter", "hc connect",
  'echo protocol | hc connect', 'hc send t7 x; hc send t9 y',
  'herdr-app do terminal.send_key --terminal t7 --keys enter',
  'herdr-app do terminal.paste',
  JSON.stringify({ args: ["hc", "send", "t7", "p 1"] }),
  JSON.stringify({ code: 'tools.bash({command:"hc send t7 x"})' }),
]) assert.ok(bypassesGate(command, ["t7"]), command);
for (const command of [
  "hc read stg-console-1", "hc get t7", "hc ls", "hc kill t9", "hc attach --observe t7",
  "hc send t9 bin/dev", "hc keys --json t9 enter", "hc send t9 'echo stg-console-1'",
  "hc run --bg --name qa bin/dev", 'hc wait t7 --output ready',
  'herdr-app do terminal.send_key --terminal t9 --keys enter',
  JSON.stringify({ args: ["hc", "send", "t9", "bin/dev"] }),
]) for (const owned of [[], ["t7"]]) assert.ok(!bypassesGate(command, owned), command);
for (const command of ["hc send alias x", "hc keys t9 enter", "hc connect"]) assert.ok(!bypassesGate(command, []), command);
for (const command of ["hc send stg-console-1 x", "hc keys prod-console-2 enter", "herdr-app do terminal.send_key --terminal stg-console-1 --keys enter"]) assert.ok(bypassesGate(command, []), command);

const t = confirmText({ env: "production", name: "prod-console-1", access: "read", purpose: "count", command: "p 1" });
assert.ok(t.includes("PRODUCTION") && t.includes("p 1") && t.includes("READ"));
for (const ok of ['Client.count', 'ReassignmentJourney.find("x").journey.client.state', 'pool.map { |f| f[:key] }.join(" ")', 'puts({ id: 1 }.to_json)', 'ActiveRecord::Base.connection.execute("SET TRANSACTION READ ONLY")', 'ActiveRecord::Base.connection.execute("select 1")', 'x.created_at, y.updated_at, z.saved_changes']) assert.deepEqual(looksMutating(ok), [], ok);
for (const bad of ['User.first.update(name: 1)', 'Client.where(x: 1).update_all(y: 2)', 'a.destroy', 'Flipper.enable(:x)', 'Job.perform_later', 'Net::HTTP.get(u)', 'ActiveRecord::Base.connection.execute("UPDATE users SET x=1")', 'ActiveRecord::Base.connection.execute(sql)', 'File.write("x", "y")', 'Foo.send(:bar)', 'Rails.cache.delete("k")', 'CdpApi.track(x)']) assert.ok(looksMutating(bad).length > 0, bad);
assert.ok(withFlags(confirmText({ env: "production", name: "prod-console-1", access: "read", purpose: "p", command: "x.update(a: 1)" }), ["calls a record-changing method"]).includes("Labelled READ, but it calls a record-changing method"));
assert.equal(withFlags("body", []), "body");
assert.ok(!withFlags(confirmText({ env: "production", name: "prod-console-1", access: "write", purpose: "p", command: "x" }), []).includes("Labelled READ"));
console.log("PASS: console-session pure helpers and approval/bypass guards");
await import("./flow.mjs");
