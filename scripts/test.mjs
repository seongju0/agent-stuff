import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { access, cp, mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const piRoot = process.env.PI_TEST_PACKAGE_ROOT ?? join(execFileSync("npm", ["root", "-g"], { encoding: "utf8" }).trim(), "@earendil-works/pi-coding-agent");
const scratch = await mkdtemp(join(tmpdir(), "agent-stuff-test-"));
const before = { HOME: process.env.HOME, PI_CODING_AGENT_DIR: process.env.PI_CODING_AGENT_DIR, PI_TODO_PATH: process.env.PI_TODO_PATH };
const env = { ...process.env, HOME: join(scratch, "home"), PI_CODING_AGENT_DIR: join(scratch, "agent"), PI_TODO_PATH: join(scratch, "todos"), PI_TEST_PACKAGE_ROOT: piRoot };

async function itemDirectories(root, entry) {
  const result = [];
  let items;
  try { items = await readdir(root, { withFileTypes: true }); }
  catch (error) { if (error.code === "ENOENT") return result; throw error; }
  for (const item of items) {
    if (!item.isDirectory()) continue;
    const path = join(root, item.name);
    try { await access(join(path, entry)); } catch (error) { if (error.code === "ENOENT") continue; throw error; }
    result.push(path);
  }
  return result.sort();
}

try {
  for (const path of [env.HOME, env.PI_CODING_AGENT_DIR]) await mkdir(path);
  for (const key of Object.keys(before)) process.env[key] = env[key];
  const extensions = await itemDirectories(join(repo, "pi/extensions"), "index.ts");
  const coreSkillDirs = await itemDirectories(join(repo, "core/skills"), "SKILL.md");
  const piSkillDirs = await itemDirectories(join(repo, "pi/skills"), "SKILL.md");
  const skillDirs = [...coreSkillDirs, ...piSkillDirs];
  assert.ok(extensions.length > 0);
  assert.ok(coreSkillDirs.length > 0);

  // Exercise adoption by copying source, preserving sibling dependencies. Real
  // Pi discovery must load entries, not lib/ or nested tests/. No lifecycle hooks
  // are fired: no provider calls, browser actions or installed user-state access.
  await cp(join(repo, "pi/extensions"), join(env.PI_CODING_AGENT_DIR, "extensions"), { recursive: true });
  await cp(join(repo, "core/skills"), join(env.PI_CODING_AGENT_DIR, "skills"), { recursive: true });
  for (const path of piSkillDirs) await cp(path, join(env.PI_CODING_AGENT_DIR, "skills", basename(path)), { recursive: true });
  const { discoverAndLoadExtensions } = await import(pathToFileURL(join(piRoot, "dist/core/extensions/loader.js")));
  const loaded = await discoverAndLoadExtensions([], scratch, env.PI_CODING_AGENT_DIR);
  assert.deepEqual(loaded.errors, []);
  assert.deepEqual(loaded.extensions.map(extension => extension.path).sort(), extensions.map(path => join(env.PI_CODING_AGENT_DIR, "extensions", basename(path), "index.ts")).sort());
  assert.ok(!loaded.extensions.some(extension => extension.tools.has("context_recap")), "Catalog does not bundle Context");
  assert.ok(!extensions.some(path => basename(path) === "context"));
  assert.ok(!extensions.some(path => basename(path) === "reply-visuals"), "Retired assistant styling/prompt extension is not copied or loaded");
  const taskExt = loaded.extensions.filter(extension => extension.tools.has("task"));
  assert.equal(taskExt.length, 1);
  assert.equal(basename(dirname(taskExt[0].path)), "task");
  const orchestrationExt = loaded.extensions.filter(extension => extension.tools.has("orchestration"));
  assert.equal(orchestrationExt.length, 1);
  assert.equal(basename(dirname(orchestrationExt[0].path)), "orchestration");
  assert.equal(loaded.extensions.filter(extension => extension.commands.has("orchestrate")).length, 1);
  assert.equal(loaded.extensions.filter(extension => extension.tools.has("subagent")).length, 1);
  const agyReview = loaded.extensions.filter(extension => extension.tools.has("agy_review"));
  assert.equal(agyReview.length, 1);
  assert.equal(basename(dirname(agyReview[0].path)), "agy-review");
  assert.deepEqual([...agyReview[0].tools.keys()], ["agy_review"]);
  assert.equal(agyReview[0].tools.get("agy_review").definition.executionMode, "sequential");
  const piSession = loaded.extensions.filter(extension => extension.tools.has("pi_session_start"));
  assert.equal(piSession.length, 1);
  assert.equal(basename(dirname(piSession[0].path)), "pi-session");
  assert.deepEqual([...piSession[0].tools.keys()], ["pi_session_start"]);
  assert.equal(piSession[0].tools.get("pi_session_start").definition.executionMode, "sequential");
  assert.ok(!loaded.extensions.some(extension => basename(dirname(extension.path)) === "todo"));
  assert.ok(!loaded.extensions.some(extension => extension.commands.has("skills")), "Copied catalog does not register the retired skill-updater command");
  console.log(`PASS: all ${extensions.length} copied Pi extension entry points load through Pi discovery; support files are not extensions.`);

  // Verify the current catalog through the optional example preferences.
  const { DefaultResourceLoader, SettingsManager } = await import(pathToFileURL(join(piRoot, "dist/index.js")));
  const exampleSettings = JSON.parse(await readFile(join(repo, "pi/settings.base.json"), "utf8"));
  const exampleSettingsManager = SettingsManager.inMemory(exampleSettings);
  assert.deepEqual(exampleSettingsManager.getNotices(), {
    cacheMisses: true, cacheWarming: true, compactionCosts: true, reasoningDrops: true,
  }, "Example preferences preserve all four enabled notices");
  const currentLoader = new DefaultResourceLoader({ cwd: scratch, agentDir: env.PI_CODING_AGENT_DIR,
    settingsManager: exampleSettingsManager, disabledBuiltinExtensions: ["mcp"],
    noPromptTemplates: true, noThemes: true, noContextFiles: true });
  await currentLoader.reload();
  const current = currentLoader.getExtensions();
  assert.deepEqual(current.errors, []);
  assert.deepEqual(current.extensions.map(extension => extension.path).sort(), loaded.extensions.map(extension => extension.path).sort());
  assert.deepEqual(currentLoader.getSkills().skills.map(skill => skill.name).sort(), skillDirs.map(path => basename(path)).sort());
  console.log("PASS: example settings discover the current extension and skill inventory.");

  if (process.env.CONTEXT_PACKAGE_DIR?.trim()) {
    const contextEntry = join(resolve(process.env.CONTEXT_PACKAGE_DIR), "src/pi/index.ts");
    const integrated = await discoverAndLoadExtensions([contextEntry], scratch, env.PI_CODING_AGENT_DIR);
    assert.deepEqual(integrated.errors, []);
    const context = integrated.extensions.filter(extension => extension.tools.has("context_recap"));
    assert.equal(context.length, 1, "Explicit standalone integration registers one Context");
    assert.ok(!context[0].tools.has("task"));
    assert.equal(integrated.extensions.filter(extension => extension.tools.has("task")).length, 1);
    console.log("PASS: explicit standalone Context plus copied catalog discover one Context and one task.");
  } else console.log("SKIP: standalone Context discovery (set CONTEXT_PACKAGE_DIR to opt in).");

  const { loadSkills } = await import(pathToFileURL(join(piRoot, "dist/core/skills.js")));
  const skills = loadSkills({ cwd: scratch, agentDir: env.PI_CODING_AGENT_DIR, skillPaths: [join(env.PI_CODING_AGENT_DIR, "skills")], includeDefaults: false });
  assert.deepEqual(skills.diagnostics, []);
  assert.equal(skills.skills.length, skillDirs.length);
  for (const name of ["plan", "research", "herdr", "pi-session", "agy-review", "draft-pr", "peer-review", "to-linear", "implement", "mermaid", "draft-skills", "orchestrate"]) {
    const renamed = skills.skills.filter(skill => skill.name === name);
    assert.equal(renamed.length, 1, `Copied catalog exposes exactly one ${name} skill`);
    assert.equal(renamed[0].filePath, join(env.PI_CODING_AGENT_DIR, "skills", name, "SKILL.md"));
    assert.equal(renamed[0].disableModelInvocation, false);
  }
  assert.ok(!skills.skills.some(skill => ["design", "codebase-design", "engineering", "open-pr", "linear-issues", "build", "writing-skills"].includes(skill.name)), "Retired skills and the reference-only engineering bundle are not advertised as skills");
  for (const relative of ["engineering/SKILL.md", "codebase-design/SKILL.md", "implement/references/code-changes.md", "implement/references/testing.md"]) {
    await assert.rejects(access(join(env.PI_CODING_AGENT_DIR, "skills", relative)), { code: "ENOENT" }, `Copied resources must not retain ${relative}`);
  }
  console.log(`PASS: all ${skills.skills.length} copied skills (${coreSkillDirs.length} core + ${piSkillDirs.length} Pi) load.`);

  // Shared guidance must survive whole-directory adoption, not resolve only
  // against files left in the development checkout. This checks local file
  // targets, not prose behavior, URL availability or Markdown anchors.
  for (const relative of [
    ...coreSkillDirs.map(dir => `${basename(dir)}/SKILL.md`),
    ...piSkillDirs.map(dir => `${basename(dir)}/SKILL.md`),
    "peer-review/README.md", "engineering/README.md",
    "engineering/code-changes.md", "engineering/codebase-design.md",
    "engineering/tests.md", "engineering/mocking.md", "engineering/observability.md",
    "agy-review/references/interactive-session.md",
    "pi-session/references/native-chat.md",
    "pi-session/references/tui.md",
    "draft-pr/references/title-and-description.md",
    "to-linear/references/issues.md",
    "to-linear/references/projects-and-milestones.md",
    "to-linear/references/documents.md",
    "to-linear/references/keeping-aligned.md",
    "walkthrough/references/pr-walkthrough.md",
    "walkthrough/references/system-views.md",
    "mermaid/references/flowcharts.md",
    "mermaid/references/sequences.md",
    "mermaid/references/states.md",
  ]) {
    const file = join(env.PI_CODING_AGENT_DIR, "skills", relative);
    const body = await readFile(file, "utf8");
    for (const [, target] of body.matchAll(/\[[^\]]+\]\(([^\s)]+)\)/g)) {
      if (/^[a-z][a-z\d+.-]*:/i.test(target) || target.startsWith("#")) continue;
      const local = target.split("#")[0];
      await assert.doesNotReject(access(resolve(dirname(file), local)), `${relative}: missing copied reference ${target}`);
    }
  }
  console.log("PASS: shared code-change guidance and stage references resolve in copied skill directories.");

  // The companion's working examples must also work in this catalog's native
  // destination. This is not a promise about every Mermaid type or renderer.
  const { render: renderMermaid } = await import(pathToFileURL(join(piRoot, "node_modules/lovely-mermaid/dist/index.js")));
  for (const name of ["flowcharts", "sequences", "states"]) {
    const body = await readFile(join(env.PI_CODING_AGENT_DIR, "skills/mermaid/references", `${name}.md`), "utf8");
    const examples = [...body.matchAll(/```mermaid\n([\s\S]*?)\n```/g)];
    assert.ok(examples.length, `${name} has a working example`);
    for (const [, source] of examples) {
      const art = renderMermaid(source);
      assert.ok(art && !art.warnings.length, `${name} example must render without warnings`);
    }
  }
  console.log("PASS: copied Mermaid flowchart/sequence/state examples render through the real native library.");

  let suites = 0;
  for (const path of extensions) {
    const test = join(path, "tests/test.mjs");
    try { await access(test); } catch (error) { if (error.code === "ENOENT") continue; throw error; }
    console.log(`\n--- ${path.slice(repo.length + 1)} ---`);
    const result = spawnSync(process.execPath, [test], { cwd: repo, env, stdio: "inherit" });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, `${path} suite failed${result.signal ? ` (${result.signal})` : ""}`);
    suites++;
  }
  for (const suite of ["tests/checkout.test.mjs", "pi/tests/mermaid.test.mjs"]) {
    const result = spawnSync(process.execPath, [join(repo, suite)], { cwd: repo, env, stdio: "inherit" });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, `${suite} flow checks failed`);
  }
  console.log(`\nPASS: copied-resource discovery, ${suites} retained extension suites, checkout flows and native Mermaid checks; temporary state only.`);
} finally {
  for (const [key, value] of Object.entries(before)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  await rm(scratch, { recursive: true, force: true });
}
