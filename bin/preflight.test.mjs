// Run: node --test bin/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

// Both are read at import time: point them at a fake ~/.claude and a fake profile first.
const tmp = (p) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `preflight-${p}-`)));
const claude = tmp('claude');
const profile = tmp('profile');
process.env.CLAUDE_CONFIG_DIR = claude;
process.env.PREFLIGHT_PROFILE = profile;
const m = await import('./preflight.mjs');

const write = (p, s) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof s === 'string' ? s : JSON.stringify(s));
};
const resetProfile = (json = {}) => {
  fs.rmSync(profile, { recursive: true, force: true });
  write(path.join(profile, 'preflight.json'), json);
};
const ctx = (over = {}) => ({ settings: {}, mcp: null, deep: false, ...over });
const repo = (remote = 'git@github.com:me/x.git') => {
  const dir = tmp('repo');
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'pipe' });
  g('init', '-q');
  if (remote) g('remote', 'add', 'origin', remote);
  return { dir, g };
};

test('the tool defaults are a valid layer and the catalog is consistent', () => {
  resetProfile();
  const r = m.resolve(tmp('nowhere'));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.layers, ['tool', 'profile']);
  const { catalog, questions } = r.config;
  for (const [id, t] of Object.entries(catalog)) {
    for (const q of Object.keys(t.questions || {})) assert.ok(questions[q], `${id}: question ${q}`);
    if (t.fallback) assert.ok(catalog[t.fallback], `${id}: fallback`);
  }
  for (const f of ['commits.md', 'issues/bug.md', 'issues/enhancement.md', 'templates/README.md']) assert.ok(r.files[f], f);
});

test('mergePatch: objects merge, values and arrays replace, null removes, origins are kept', () => {
  const origins = {};
  const base = m.mergePatch({}, { a: { x: 1, y: 2 }, list: [1, 2], keep: true }, 'tool', origins);
  const out = m.mergePatch(base, { a: { y: 3, z: null }, list: [9], keep: null, tools: { gh: {} } }, 'profile', origins);
  assert.deepEqual(out, { a: { x: 1, y: 3 }, list: [9], tools: { gh: {} } });
  assert.equal(origins['a.x'], 'tool');
  assert.equal(origins['a.y'], 'profile');
  assert.equal(origins.keep, 'profile, removed');
  assert.equal(origins['tools.gh'], 'profile');
});

test('validate: closed objects reject unknown keys with a hint, null is always allowed', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(m.ROOT, 'schema.json'), 'utf8'));
  assert.deepEqual(m.validate({ gti: {} }, schema), ['gti: unknown key, did you mean "git"?']);
  assert.deepEqual(m.validate({ level: 'expert' }, schema), ['level: "expert" is not one of beginner, advanced']);
  assert.deepEqual(m.validate({ git: { labels: { bug: null } }, commits: null }, schema), []);
  assert.deepEqual(m.validate({ git: { labels: { x: { colour: 'fff' } } } }, schema), ['git.labels.x.colour: unknown key, did you mean "color"?']);
  assert.deepEqual(m.validate({ files: { 'templates/CLAUDE.md': 'x' } }, schema), ['files.templates/CLAUDE.md: expected null, got string']);
});

test('layers: profile, team and matching local layers, in order; files replace by name and can be removed', () => {
  resetProfile({ git: { issues: true, labels: { macos: { color: 'c5def5' } } } });
  write(path.join(profile, 'templates/README.md'), '## Mine\n');
  write(path.join(profile, 'conventions.md'), 'my rules');
  const work = tmp('work');
  const { dir } = repo('ssh://git@gitlab.corp.lan/team/app.git');
  const app = path.join(work, 'app');
  fs.renameSync(dir, app);
  write(path.join(app, '.preflight/preflight.json'), { git: { labels: { backend: { color: '000000' } } } });
  write(path.join(profile, 'projects/work/preflight.json'), { match: [work], git: { issues: false }, files: { 'conventions.md': null, 'templates/docs': null } });
  write(path.join(profile, 'projects/other/preflight.json'), { match: [tmp('elsewhere')], git: { releases: false } });

  const r = m.resolve(app);
  assert.deepEqual(r.layers, ['tool', 'profile', 'team', 'local:work']);
  assert.equal(r.config.git.issues, false);
  assert.notEqual(r.config.git.releases, false); // the other local layer does not match
  assert.ok(r.config.git.labels.bug && r.config.git.labels.macos && r.config.git.labels.backend);
  assert.equal(r.files['templates/README.md'].origin, 'profile');
  assert.equal(r.files['templates/CHANGELOG.md'].origin, 'tool'); // one file replaced, the others stay
  assert.equal(r.files['conventions.md'], undefined);
  assert.equal(r.files['templates/docs/notes.md'], undefined);
  assert.equal(r.origins['git.issues'], 'local:work');

  assert.ok(m.resolve(tmp('home')).files['conventions.md']); // outside the work folder, the profile's rules apply
});

test('a broken layer is skipped whole and every mistake is reported, tool settings included', () => {
  resetProfile({ language: 'fr', gti: {}, tools: { ponytail: { levle: 'ultra' }, slakc: {} } });
  const r = m.resolve(tmp('x'));
  assert.equal(r.config.language, undefined);
  const all = r.errors.join('\n');
  for (const want of ['gti: unknown key, did you mean "git"', 'tools.ponytail.levle: unknown setting, did you mean "level"', 'tools.slakc: not in the catalog, did you mean "slack"'])
    assert.ok(all.includes(want), want);
  resetProfile({ tools: { ponytail: { level: 'loud' } } });
  assert.match(m.toolErrors(m.resolve(tmp('x')).config).join(), /"loud" is not one of off, lite, full, ultra/);
});

test('headings skips code fences and placeholders', () => {
  assert.deepEqual(m.headings('## A\n```\n## not\n```\n## {{version}}\n## B'), ['A', 'B']);
});

test('audit follows the resolved templates', () => {
  resetProfile({ author: 'Me', audit: { require: { ci: '.github/workflows/test.yml|.github/workflows/ci.yml' } } });
  const dir = tmp('proj');
  fs.cpSync(path.join(m.ROOT, 'defaults/templates'), dir, { recursive: true });
  // English only by default; a layer opts into translated twins.
  assert.deepEqual(Object.keys(m.resolve(tmp('x')).files).filter((f) => f.includes('.fr.')), []);
  for (const [doc, twin] of [['README.md', 'README.fr.md'], ['docs/notes.md', 'docs/notes.fr.md']])
    for (const to of [path.join(profile, 'templates'), dir]) write(path.join(to, twin), fs.readFileSync(path.join(m.ROOT, 'defaults/templates', doc), 'utf8'));
  const r = m.resolve(tmp('x'));
  write(path.join(dir, 'LICENSE'), 'MIT License\n\nCopyright (c) 2026 Me\n');
  write(path.join(dir, '.github/workflows/ci.yml'), '');
  assert.deepEqual(m.audit(dir, r), []);

  fs.rmSync(path.join(dir, 'docs/notes.fr.md'));
  write(path.join(dir, 'README.md'), '## Features\n## Install\n## Extra\n');
  write(path.join(dir, 'CHANGELOG.md'), '## 1.0.0\n');
  write(path.join(dir, 'LICENSE'), 'MIT License\n\nCopyright (c) 2026 Someone\n');
  const issues = m.audit(dir, r).join('\n');
  for (const want of ['missing docs/notes.fr.md', 'README.md: missing sections: Usage', 'twins out of sync', 'CHANGELOG.md: headings', 'copyright holder'])
    assert.match(issues, new RegExp(want));
});

test('pluginProblems spots a missing interpreter and a skill without SKILL.md', () => {
  const dir = tmp('plugin');
  write(path.join(dir, 'hooks/hooks.json'), { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'no-such-interpreter-xyz run.js' }] }] } });
  fs.mkdirSync(path.join(dir, 'skills/empty'), { recursive: true });
  assert.deepEqual(m.pluginProblems(dir), ['needs `no-such-interpreter-xyz`, not found', 'skill empty has no SKILL.md']);
  assert.deepEqual(m.pluginProblems(path.join(dir, 'nope')), ['install folder missing']);
});

test('cli: install for this OS, then setup and login; a URL is shown, never run', () => {
  const tool = { kind: 'cli', bin: 'no-such-cli-xyz', install: { [process.platform]: 'pkg install xyz' }, setup: 'xyz init', auth: 'xyz login', fallback: 'xyz-mcp' };
  const r = m.toolState('xyz', tool, {}, ctx());
  assert.match(r.msg, /not installed \(if it cannot be installed: xyz-mcp\)/);
  assert.deepEqual(r.actions, [{ run: 'pkg install xyz' }, { run: 'xyz init' }, { manual: 'log in: ! xyz login' }]);
  assert.deepEqual(m.toolState('xyz', { ...tool, install: { [process.platform]: 'https://x.dev' } }, {}, ctx()).actions[0], { manual: 'install no-such-cli-xyz: https://x.dev' });
});

test('cli: a missing dependency and a missing hook (the rtk + rg case)', () => {
  const tool = { kind: 'cli', bin: 'node', hook: 'node hook', setup: 'node init', needs: [{ bin: 'no-such-rg-xyz', install: { [process.platform]: 'pkg install rg' } }] };
  const r = m.toolState('rtk', tool, {}, ctx());
  assert.match(r.msg, /needs `no-such-rg-xyz` on PATH; its hook is missing/);
  assert.deepEqual(r.actions, [{ run: 'pkg install rg' }, { run: 'node init' }]);
  assert.equal(m.toolState('rtk', { ...tool, needs: [] }, {}, ctx({ settings: { hooks: { PreToolUse: [{ hooks: [{ command: 'node hook claude' }] }] } } })).ok, true);
});

test('plugin: smoke test, disabled, connector, missing env var', () => {
  const dir = path.join(claude, 'plugins/cache/x/pony/1.0.0');
  write(path.join(dir, 'hooks/activate.js'), 'console.log("PONY ACTIVE")');
  write(path.join(claude, 'plugins/installed_plugins.json'), { plugins: { 'pony@x': [{ installPath: dir }] } });
  const tool = { kind: 'plugin', id: 'pony@y', smoke: { run: [process.execPath, 'hooks/activate.js'], expect: 'PONY ACTIVE' } };
  const on = ctx({ settings: { enabledPlugins: { 'pony@x': true } }, deep: true });
  assert.equal(m.toolState('pony', tool, {}, on).msg, 'pony: ok (smoke test passed)'); // found by bare name
  assert.match(m.toolState('pony', { ...tool, smoke: { ...tool.smoke, expect: 'nope' } }, {}, on).msg, /smoke test failed/);
  assert.deepEqual(m.toolState('pony', tool, {}, ctx()).actions, [{ run: 'claude plugin enable pony@x' }]);
  assert.match(m.toolState('pony', { ...tool, env: ['NO_SUCH_TOKEN_XYZ'] }, {}, on).msg, /NO_SUCH_TOKEN_XYZ is not set/);
  const notion = { kind: 'plugin', id: 'notion@m', marketplace: 'o/r', connector: 'mcp.notion.com' };
  assert.match(m.toolState('notion', notion, {}, ctx({ mcp: 'claude.ai Notion: https://mcp.notion.com/mcp - ✔' })).msg, /claude.ai connector/);
  assert.equal(m.toolState('notion', notion, {}, ctx()).ok, true); // fast check: connectors left to doctor
  assert.equal(m.toolState('notion', notion, {}, ctx({ mcp: '' })).actions[0].run, 'claude plugin install notion --marketplace o/r');
});

test('folder: an Obsidian vault gets allowed in settings', () => {
  const vault = tmp('vault');
  const tool = { kind: 'folder', param: 'vault' };
  const r = m.toolState('obsidian', tool, { vault }, ctx());
  const s = {};
  r.actions[0].settings(s);
  assert.deepEqual(s.permissions.additionalDirectories, [vault]);
  assert.equal(m.toolState('obsidian', tool, { vault }, ctx({ settings: s })).ok, true);
  assert.match(m.toolState('obsidian', tool, {}, ctx()).msg, /no vault folder set/);
});

test('plan installs a shared plugin once (jira + confluence)', () => {
  resetProfile();
  const { catalog } = m.resolve(tmp('x')).config;
  const results = ['jira', 'confluence'].map((id) => m.toolState(id, catalog[id], {}, ctx({ mcp: '' })));
  assert.equal(m.plan(results).filter((a) => a.run?.startsWith('claude plugin install atlassian')).length, 1);
  assert.deepEqual(m.plan(results, ['nothing']), []);
});

test('commit check: installed by default, left alone when the repo manages hooks, removed when turned off', () => {
  resetProfile();
  const { dir, g } = repo();
  const r = m.resolve(dir);
  const state = m.commitHookState(dir, r.config);
  assert.equal(state.ok, false);
  const { file, content, mode } = state.actions[0];
  write(file, content);
  fs.chmodSync(file, mode);
  assert.equal(m.commitHookState(dir, r.config).ok, true);
  assert.match(m.commitHookState(dir, { ...r.config, commits: { check: false } }).actions[0].remove, /commit-msg$/);
  fs.rmSync(file);
  g('config', 'core.hooksPath', '.husky');
  assert.match(m.commitHookState(dir, r.config).msg, /manages its hooks/);
  assert.equal(m.commitHookState(dir, { ...r.config, commits: { check: false } }), null);
});

test('commit check script accepts the format and rejects the rest', { skip: process.platform === 'win32' }, () => {
  resetProfile();
  const dir = tmp('hook');
  const script = path.join(dir, 'commit-msg');
  const config = m.resolve(dir).config;
  write(script, m.commitHookScript(config));
  const run = (msg) => {
    write(path.join(dir, 'msg'), msg);
    return spawnSync('sh', [script, path.join(dir, 'msg')]).status === 0;
  };
  assert.ok(run('feat(ui): add a dark theme\n'));
  assert.ok(run('fix!: drop the old flag\n# a comment from the editor\n'));
  assert.ok(run("Merge branch 'x'\n\nlong body is fine for merges\n"));
  assert.ok(run('docs: one line\n# ------------------------ >8 ------------------------\ndiff --git a b\n'));
  assert.ok(!run('Update README.md\n'));
  assert.ok(!run('feature: not a type\n'));
  assert.ok(!run('fix: crash\n\nCo-Authored-By: Claude <x@y>\n'));
  write(script, m.commitHookScript({ ...config, commits: { oneLine: false } }));
  assert.ok(run('fix: crash\n\nexplained here\n'));
});

test('parseCommit and nextVersion: feat minor, fix patch, breaking major except before 1.0', () => {
  assert.deepEqual(m.parseCommit('feat(preview): mask secrets'), { type: 'feat', scope: 'preview', breaking: false, desc: 'mask secrets' });
  assert.equal(m.parseCommit('fix!: drop the old flag').breaking, true);
  assert.equal(m.parseCommit('refactor: x', 'BREAKING CHANGE: config moved').breaking, true);
  assert.equal(m.parseCommit('Update README.md'), null);
  resetProfile();
  const types = m.resolve(tmp('x')).config.git.commitTypes;
  const c = (type, breaking = false) => ({ type, breaking });
  assert.deepEqual(m.nextVersion('0.7.0', [c('fix'), c('feat'), c('docs')], types), { bump: 'minor', version: '0.8.0' });
  assert.deepEqual(m.nextVersion('0.1.0', [c('fix'), c('perf')], types), { bump: 'patch', version: '0.1.1' });
  assert.deepEqual(m.nextVersion('0.4.1', [c('feat', true)], types), { bump: 'minor', version: '0.5.0' });
  assert.deepEqual(m.nextVersion('1.4.1', [c('feat', true)], types), { bump: 'major', version: '2.0.0' });
  assert.deepEqual(m.nextVersion('1.0.0', [c('docs'), c('ci')], types), { bump: null, version: '1.0.0' });
  assert.deepEqual(m.nextVersion(null, [c('feat')], types), { bump: 'minor', version: '0.1.0' });
  assert.ok(m.newer('0.10.0', '0.9.3') && !m.newer('0.6.0', '0.6.0') && m.newer('0.1.0', null));
});

test('repoInfo and gitContext on a real repo', () => {
  resetProfile();
  const { dir, g } = repo('ssh://git@gitlab.corp.lan/team/app.git');
  g('commit', '-q', '--allow-empty', '-m', 'feat: first');
  g('tag', 'v0.1.0');
  for (const msg of ['fix: crash on empty input', 'docs: explain', 'chore: release 0.1.1', 'Update README.md']) g('commit', '-q', '--allow-empty', '-m', msg);
  write(path.join(dir, 'CHANGELOG.md'), '# Changelog\n\n## 0.1.1 (2026-11-30)\n');
  g('add', 'CHANGELOG.md');
  g('commit', '-q', '-m', 'docs: date the changelog');
  g('commit', '-q', '--allow-empty', '-m', 'feat: after the changelog edit');
  const gitCfg = m.resolve(dir).config.git;
  const info = m.repoInfo(dir, gitCfg);
  assert.equal(info.host, 'gitlab');
  assert.equal(info.hostname, 'gitlab.corp.lan');
  assert.deepEqual(info.commits.map((x) => x.subject), ['feat: after the changelog edit', 'docs: date the changelog', 'Update README.md', 'docs: explain', 'fix: crash on empty input']);
  assert.deepEqual(info.userFacing.map((x) => x.subject), ['feat: after the changelog edit', 'fix: crash on empty input']);
  assert.deepEqual(info.pending.map((x) => x.subject), ['feat: after the changelog edit']); // the fix came before the CHANGELOG edit
  assert.equal(info.version, '0.2.0');
  assert.equal(info.untagged, '0.1.1');
  const text = m.gitContext(info, gitCfg);
  assert.match(text, /Issues go to GitLab \(glab, gitlab\.corp\.lan\)/);
  assert.match(text, /never tagged/);
  assert.match(text, /next release would be v0\.2\.0 \(minor\)/);
  assert.match(text, /1 user-facing commit\(s\) came after the last CHANGELOG\.md edit.*never block/);
  const off = m.gitContext(info, { ...gitCfg, issues: false, releases: false });
  assert.match(off, /Never offer to open issues/);
  assert.match(off, /Never offer releases/);
  assert.equal(m.repoInfo(tmp('notgit'), gitCfg), null);
});

test('session context: caveman, commit rule, problems, conventions inlined or pointed to', () => {
  resetProfile({ language: 'fr', tools: { caveman: {} } });
  write(path.join(profile, 'conventions.md'), '# my rules');
  let r = m.resolve(tmp('x'));
  const results = m.checks(r);
  const text = m.sessionContext(r, results);
  assert.match(text, /language \(fr\)/);
  assert.match(text, /caveman mode is ON/);
  assert.match(text, /full, normal prose for: code reviews/);
  assert.match(text, /commit rule \(tool\):\n# Commit messages/);
  assert.match(text, /attribution: Claude Code still adds/);
  assert.match(text, /conventions \(profile\):\n# my rules/);

  write(path.join(profile, 'conventions.md'), 'x'.repeat(20000));
  r = m.resolve(tmp('x'));
  const long = m.sessionContext(r, results);
  assert.match(long, /too long to inline here: read that file/);
  assert.ok(long.length < 10000);
});

test('testsTouched: a test file, test code added next to the code, code without a test, no code', () => {
  const { dir, g } = repo();
  const commit = (files, msg) => {
    for (const [f, c] of Object.entries(files)) write(path.join(dir, f), c);
    g('add', '-A');
    g('commit', '-q', '-m', msg);
    return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD']).toString().trim();
  };
  assert.equal(m.testsTouched(dir, commit({ 'grid.go': 'package x', 'grid_test.go': 'package x' }, 'feat: grid')), 'yes');
  assert.equal(m.testsTouched(dir, commit({ 'src/lib.rs': 'fn a() {}\n#[cfg(test)]\nmod t { #[test] fn works() {} }' }, 'fix: inline rust test')), 'yes');
  assert.equal(m.testsTouched(dir, commit({ 'src/main.swift': 'let a = 1' }, 'fix: no test')), 'none');
  assert.equal(m.testsTouched(dir, commit({ 'README.md': 'hi' }, 'fix: typo in the readme')), 'no code');
});

test('detectLanguages counts the files git tracks, most used first', () => {
  resetProfile();
  const { catalog } = m.resolve(tmp('x')).config;
  const { dir, g } = repo();
  for (const f of ['a.swift', 'b.swift', 'Sources/c.swift', 'tool.go', 'README.md', 'notes.txt']) write(path.join(dir, f), 'x');
  write(path.join(dir, 'build/ignored.rs'), 'x');
  write(path.join(dir, '.gitignore'), 'build/\n');
  g('add', '-A');
  assert.deepEqual(m.detectLanguages(dir, catalog), [
    { id: 'swift-lsp', label: 'Swift', files: 3, main: true },
    { id: 'gopls-lsp', label: 'Go', files: 1, main: false },
  ]);
  assert.deepEqual(m.detectLanguages(tmp('notgit'), catalog), []);
});

test('detectHosts reads the origin of the repo and of the repos next to it', () => {
  const parent = tmp('ws');
  const mk = (name, remote) => {
    const { dir } = repo(remote);
    fs.renameSync(dir, path.join(parent, name));
    return path.join(parent, name);
  };
  const here = mk('app', 'git@github.com:me/app.git');
  mk('lib', 'https://github.com/me/lib.git');
  mk('work', 'ssh://git@gitlab.corp.lan/team/work.git');
  mk('local', null);
  fs.mkdirSync(path.join(parent, 'notes'));
  assert.deepEqual(m.detectHosts(here), {
    github: { hostnames: { 'github.com': true }, repos: 2, current: true },
    gitlab: { hostnames: { 'gitlab.corp.lan': true }, repos: 1, current: false },
  });
});

test('discoverFolders finds the vaults an app lists, most recent first, existing only', () => {
  const home = tmp('apphome');
  const old = path.join(home, 'Old'), recent = path.join(home, 'Recent');
  fs.mkdirSync(old);
  fs.mkdirSync(recent);
  const conf = path.join(home, 'obsidian.json');
  write(conf, { vaults: { a: { path: old, ts: 1 }, b: { path: recent, ts: 5 }, c: { path: path.join(home, 'Gone'), ts: 9 } } });
  const tool = { kind: 'folder', param: 'vault', discover: { files: { [process.platform]: [conf] }, path: 'vaults.*.path', rank: 'ts' } };
  assert.deepEqual(m.discoverFolders(tool), [recent, old]);
  assert.match(m.toolState('obsidian', tool, {}, ctx()).msg, /Recent not readable by Claude yet/); // no vault set: the found one is used
  assert.deepEqual(m.discoverFolders({ kind: 'folder' }), []);
});

test('ponytail, caveman and rtk are picked by default, and a profile can drop one', () => {
  resetProfile();
  const r = m.resolve(tmp('x'));
  assert.deepEqual(Object.keys(r.config.tools).sort(), ['caveman', 'ponytail', 'rtk']);
  for (const id of ['caveman', 'ponytail', 'rtk']) assert.equal(r.config.catalog[id].questions, undefined, `${id} is never asked`);
  resetProfile({ tools: { caveman: null, github: {} } });
  assert.deepEqual(Object.keys(m.resolve(tmp('x')).config.tools).sort(), ['github', 'ponytail', 'rtk']);
});

test('detectContexts finds folders next to the project that group several repos', () => {
  const ws = tmp('ws2');
  const at = (rel, remote) => {
    const { dir } = repo(remote);
    fs.mkdirSync(path.dirname(path.join(ws, rel)), { recursive: true });
    fs.renameSync(dir, path.join(ws, rel));
  };
  at('app', 'git@github.com:me/app.git');
  at('work/api', 'ssh://git@gitlab.corp.lan/t/api.git');
  at('work/web', 'ssh://git@gitlab.corp.lan/t/web.git');
  at('client/one', 'git@github.com:client/one.git');
  fs.mkdirSync(path.join(ws, 'notes/drafts'), { recursive: true });
  const found = m.detectContexts(path.join(ws, 'app'));
  assert.deepEqual(found.map((c) => [path.basename(c.path), c.repos, c.hosts]), [['work', 2, { 'gitlab.corp.lan': 2 }]]); // client has one repo: not a group
});

test('session summary: layers, tools, git rules of this folder, problems', () => {
  resetProfile({ tools: { ponytail: { level: 'lite' }, github: {} } });
  const { dir, g } = repo();
  g('commit', '-q', '--allow-empty', '-m', 'feat: first');
  write(path.join(dir, 'CHANGELOG.md'), '# Changelog\n');
  const r = m.resolve(dir);
  const text = m.sessionSummary(r, m.repoInfo(dir, r.config.git), 2);
  const name = path.basename(dir);
  assert.equal(text, `preflight-env (tool → profile): ponytail lite, caveman, rtk, github\n${name}: issues on · releases on · commit check on · v0.1.0 due · 1 not in the changelog\n⚠ 2 problem(s), run /preflight doctor`);
  assert.equal(m.sessionSummary(r, null), 'preflight-env (tool → profile): ponytail lite, caveman, rtk, github');
});

test('no changelog pass without a CHANGELOG.md or with releases off', () => {
  resetProfile();
  const { dir, g } = repo();
  g('commit', '-q', '--allow-empty', '-m', 'feat: first');
  const gitCfg = m.resolve(dir).config.git;
  assert.deepEqual(m.repoInfo(dir, gitCfg).pending, []);
  write(path.join(dir, 'CHANGELOG.md'), '# Changelog\n');
  assert.equal(m.repoInfo(dir, gitCfg).pending.length, 1);
  assert.deepEqual(m.repoInfo(dir, { ...gitCfg, releases: false }).pending, []);
});

test('a tool picked for one folder is used there only but installed for the whole machine', () => {
  resetProfile({ tools: { obsidian: {} } });
  const work = tmp('work');
  write(path.join(profile, 'projects', 'work', 'preflight.json'), { match: [work], tools: { notion: {}, jira: {} } });
  const elsewhere = m.resolve(tmp('perso'));
  assert.ok(!('notion' in elsewhere.config.tools));
  assert.ok('notion' in m.resolve(work).config.tools);
  const all = m.machineTools(elsewhere);
  for (const id of ['obsidian', 'notion', 'jira', 'ponytail']) assert.ok(id in all.tools, id);
  assert.equal(all.catalog.notion.kind, 'plugin');
  assert.match(m.sessionSummary(m.resolve(work), null), /local:work\): (notion|jira), (notion|jira), /);
});

test('Claude shows the commits it proposes unless a layer turns it off', () => {
  resetProfile();
  const on = m.sessionContext(m.resolve(tmp('a')), [], null);
  assert.match(on, /show the commits you propose/);
  resetProfile({ commits: { propose: false } });
  assert.doesNotMatch(m.sessionContext(m.resolve(tmp('b')), [], null), /show the commits you propose/);
});

test('folder rules hold wherever Claude was started: context line and guard', () => {
  resetProfile({ tools: { obsidian: {} } });
  const work = tmp('work');
  fs.mkdirSync(path.join(work, 'app'));
  write(path.join(profile, 'projects', 'work', 'preflight.json'), { match: [work], git: { issues: false, releases: false }, tools: { jira: {}, obsidian: null } });
  const home = tmp('home');
  const [line] = m.otherFolders(m.resolve(home));
  assert.match(line, /issues off; releases off; tools there: jira; not used there: obsidian/);
  assert.deepEqual(m.otherFolders(m.resolve(work)), []);
  assert.equal(m.commandDir(`cd ${work}/app && gh issue create`, home), path.join(work, 'app'));
  assert.equal(m.commandDir(`git -C "${work}" tag v1`, home), work);
  assert.match(m.guard(`cd ${work}/app && gh issue create -t x`, home), /issues are off .* local:work/);
  assert.match(m.guard('glab release create v1', work), /releases are off/);
  assert.match(m.guard('git tag -a v1.0.0 -m x', work), /releases are off/);
  for (const ok of ['git tag', 'git tag -l', 'git tag --sort=-v:refname', 'gh issue list', 'git commit -m "feat: tag"']) assert.equal(m.guard(ok, work), null, ok);
  assert.equal(m.guard('gh issue create', home), null);
});

test('the guard sees gh api and glab api creations', () => {
  resetProfile();
  const work = tmp('work');
  write(path.join(profile, 'projects', 'work', 'preflight.json'), { match: [work], git: { issues: false, releases: false } });
  for (const [cmd, key] of [
    ['gh api repos/o/r/issues -f title=x', 'issues'],
    ['gh api -X POST /repos/{owner}/{repo}/issues --input -', 'issues'],
    ['gh api \\\n  --method POST \\\n  "repos/o/r/releases"', 'releases'],
    ["gh api -f body='a; b' repos/o/r/issues", 'issues'],
    ['glab api projects/:id/issues -X=POST', 'issues'],
    ['glab api projects/:id/releases -ftag_name=v1', 'releases'],
  ])
    assert.match(m.guard(cmd, work) || '', new RegExp(`${key} are off`), cmd);
  for (const ok of [
    'gh api repos/o/r/issues',
    'gh api -X GET repos/o/r/issues -f state=open',
    'gh api repos/o/r/issues/5/comments -f body=x',
    'gh api repos/o/r/issues/5 -X PATCH -f state=closed',
    'gh api repos/o/r/releases/latest',
  ])
    assert.equal(m.guard(ok, work), null, ok);
});

test('the hook refuses issues and releases made through GitHub and GitLab MCP servers', () => {
  resetProfile();
  const work = tmp('work');
  write(path.join(profile, 'projects', 'work', 'preflight.json'), { match: [work], git: { issues: false, releases: false } });
  const matcher = new RegExp(`^(?:${JSON.parse(fs.readFileSync(path.join(m.ROOT, 'hooks/hooks.json'), 'utf8')).hooks.PreToolUse[0].matcher})$`);
  const hook = (tool_name, tool_input, cwd = work) =>
    spawnSync(process.execPath, [path.join(m.ROOT, 'bin/preflight.mjs'), 'pre-tool'], { input: JSON.stringify({ tool_name, tool_input, cwd }), encoding: 'utf8' }).stdout;
  for (const [tool, input] of [
    ['mcp__github__create_issue', {}],
    ['mcp__plugin_github_github__issue_write', { method: 'create' }],
    ['mcp__gitlab__create_release', {}],
  ]) {
    assert.match(tool, matcher);
    assert.match(hook(tool, input), /"deny"/, tool);
  }
  assert.equal(hook('mcp__github__create_issue', {}, tmp('home')), '');
  assert.equal(hook('mcp__github__issue_write', { method: 'update' }), '');
  for (const ok of ['mcp__github__add_issue_comment', 'mcp__github__list_issues', 'mcp__atlassian__createJiraIssue', 'mcp__linear__create_issue'])
    assert.equal(m.mcpCreates(ok), null, ok);
  assert.match('Bash', matcher);
});

test('a broken folder layer keeps issues and releases closed instead of falling back to looser rules', () => {
  const work = tmp('work');
  const home = tmp('home');
  const layer = path.join(profile, 'projects', 'work', 'preflight.json');
  const broken = (json) => {
    resetProfile();
    write(layer, json);
  };
  // A typo next to a readable match: closed in that folder, open elsewhere.
  broken({ match: [work], gti: { issues: false } });
  assert.match(m.guard('gh issue create', work), /issues are off .*local:work, broken/);
  assert.match(m.guard('git tag v1', work), /releases are off/);
  assert.equal(m.guard('gh issue create', home), null);
  assert.match(m.otherFolders(m.resolve(home))[0], /issues off; releases off/);
  // "match" as a string is a mistake, still readable.
  broken({ match: work, git: { issues: false } });
  assert.match(m.guard('gh issue create', work), /broken/);
  assert.equal(m.guard('gh issue create', home), null);
  // No way to tell which folder it is about: closed everywhere.
  for (const lost of ['{ "match": [', { mathc: [work] }, { match: 3 }]) {
    broken(lost);
    assert.match(m.guard('gh issue create', home), /broken/, JSON.stringify(lost));
  }
  // Team layer, same rule.
  resetProfile();
  const { dir } = repo();
  write(path.join(dir, '.preflight', 'preflight.json'), '{ oops');
  assert.match(m.guard('gh issue create', dir), /team, broken/);
});

test('the catalog check knows how to verify every entry', async () => {
  const { targets } = await import('./catalog-check.mjs');
  const catalog = JSON.parse(fs.readFileSync(new URL('../defaults/catalog.json', import.meta.url), 'utf8'));
  const list = targets(catalog.catalog || catalog);
  const kinds = (tool) => list.filter((t) => t.tool === tool).map((t) => `${t.kind} ${typeof t.arg === 'string' ? t.arg : t.arg.id}`);
  assert.deepEqual(kinds('notion'), ['plugin notion@claude-plugins-official', 'host mcp.notion.com']);
  assert.deepEqual(kinds('rtk').filter((k) => !k.startsWith('url')), ['brew rtk', 'brew ripgrep', 'winget BurntSushi.ripgrep.MSVC', 'apt ripgrep']);
  // Every plugin and every install command is covered: a new shape of entry must teach the check first.
  for (const [id, t] of Object.entries(catalog.catalog || catalog)) {
    if (t.kind === 'plugin') assert.ok(list.some((x) => x.tool === id && x.kind === 'plugin'), id);
    for (const cmd of Object.values(t.install || {})) assert.ok(list.some((x) => x.tool === id && (x.arg === cmd || cmd.includes(x.arg))), `${id}: ${cmd}`);
  }
});
