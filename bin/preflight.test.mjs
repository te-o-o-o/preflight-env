// Run: node --test bin/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Both are read at import time: point them at a fake ~/.claude and a fake profile first.
const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `preflight-${p}-`));
const claude = tmp('claude');
const profileDir = tmp('profile');
process.env.CLAUDE_CONFIG_DIR = claude;
process.env.PREFLIGHT_PROFILE = profileDir;
import { execFileSync } from 'node:child_process';
const { ROOT, headings, audit, pluginProblems, toolState, checks, plan, sessionContext, loadCatalog, parseCommit, nextVersion, newer, repoInfo, gitContext } = await import('./preflight.mjs');

const write = (p, s) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof s === 'string' ? s : JSON.stringify(s));
};
const ctx = (over = {}) => ({ settings: {}, mcp: null, deep: false, ...over });
const catalog = loadCatalog(null);

test('the catalog is consistent: every question option is a tool, every tool has a kind', () => {
  for (const q of catalog.questions) for (const id of q.options) assert.ok(catalog.tools[id], `${q.id} -> ${id}`);
  for (const [id, t] of Object.entries(catalog.tools)) {
    assert.ok(['cli', 'plugin', 'folder'].includes(t.kind), id);
    if (t.fallback) assert.ok(catalog.tools[t.fallback], `${id} fallback`);
  }
});

test('headings skips code fences and placeholders', () => {
  assert.deepEqual(headings('## A\n```\n## not\n```\n## {{version}}\n## B'), ['A', 'B']);
});

test('a project copied from the templates passes the audit, a drifted one does not', () => {
  const dir = tmp('proj');
  const tdir = path.join(ROOT, 'templates');
  fs.cpSync(tdir, dir, { recursive: true });
  write(path.join(dir, 'LICENSE'), 'MIT License\n\nCopyright (c) 2026 Me\n');
  write(path.join(dir, '.github/workflows/ci.yml'), '');
  const profile = { author: 'Me', audit: { extra: ['.github/workflows/test.yml|.github/workflows/ci.yml'] } };
  assert.deepEqual(audit(dir, profile, tdir), []);

  fs.rmSync(path.join(dir, 'docs/notes.fr.md'));
  write(path.join(dir, 'README.md'), '## Features\n## Install\n## Extra\n');
  write(path.join(dir, 'CHANGELOG.md'), '## 1.0.0\n');
  const issues = audit(dir, { ...profile, author: 'Someone else' }, tdir).join('\n');
  for (const want of ['missing docs/notes.fr.md', 'README.md: missing sections: Usage', 'twins out of sync', 'CHANGELOG.md: headings', 'copyright holder'])
    assert.match(issues, new RegExp(want));
});

test('pluginProblems spots a missing interpreter and a skill without SKILL.md', () => {
  const dir = tmp('plugin');
  write(path.join(dir, 'hooks/hooks.json'), { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'no-such-interpreter-xyz run.js' }] }] } });
  fs.mkdirSync(path.join(dir, 'skills/empty'), { recursive: true });
  assert.deepEqual(pluginProblems(dir), ['needs `no-such-interpreter-xyz`, not found', 'skill empty has no SKILL.md']);
  assert.deepEqual(pluginProblems(path.join(dir, 'nope')), ['install folder missing']);
});

test('cli: missing binary proposes the install for this OS, then setup and login', () => {
  const tool = { kind: 'cli', bin: 'no-such-cli-xyz', install: { [process.platform]: 'pkg install xyz' }, setup: 'xyz init', auth: 'xyz login', fallback: 'xyz-mcp' };
  const r = toolState('xyz', tool, {}, ctx());
  assert.equal(r.ok, false);
  assert.match(r.msg, /not installed \(if it cannot be installed: xyz-mcp\)/);
  assert.deepEqual(r.actions, [{ run: 'pkg install xyz' }, { run: 'xyz init' }, { manual: 'log in: ! xyz login' }]);
  // A URL is shown, never run.
  assert.deepEqual(toolState('xyz', { ...tool, install: { [process.platform]: 'https://x.dev' } }, {}, ctx()).actions[0], { manual: 'install no-such-cli-xyz: https://x.dev' });
});

test('cli: present binary with a missing dependency and a missing hook (the rtk + rg case)', () => {
  const tool = { kind: 'cli', bin: 'node', hook: 'node hook', setup: 'node init', needs: [{ bin: 'no-such-rg-xyz', install: { [process.platform]: 'pkg install rg' } }] };
  const r = toolState('rtk', tool, {}, ctx());
  assert.equal(r.ok, false);
  assert.match(r.msg, /needs `no-such-rg-xyz` on PATH; its hook is missing/);
  assert.deepEqual(r.actions, [{ run: 'pkg install rg' }, { run: 'node init' }]);
  assert.equal(toolState('rtk', { ...tool, needs: [] }, {}, ctx({ settings: { hooks: { PreToolUse: [{ hooks: [{ command: 'node hook claude' }] }] } } })).ok, true);
});

test('plugin: smoke test, disabled, connector, missing env var', () => {
  const dir = path.join(claude, 'plugins/cache/x/pony/1.0.0');
  write(path.join(dir, 'hooks/activate.js'), 'console.log("PONY ACTIVE")');
  write(path.join(claude, 'plugins/installed_plugins.json'), { plugins: { 'pony@x': [{ installPath: dir }] } });
  const tool = { kind: 'plugin', id: 'pony@y', smoke: { run: [process.execPath, 'hooks/activate.js'], expect: 'PONY ACTIVE' } };
  const on = ctx({ settings: { enabledPlugins: { 'pony@x': true } }, deep: true });
  assert.deepEqual(toolState('pony', tool, {}, on), { area: 'pony', ok: true, msg: 'pony: ok (smoke test passed)', actions: [] }); // found by bare name
  assert.match(toolState('pony', { ...tool, smoke: { ...tool.smoke, expect: 'nope' } }, {}, on).msg, /smoke test failed/);
  assert.deepEqual(toolState('pony', tool, {}, ctx()).actions, [{ run: 'claude plugin enable pony@x' }]);
  assert.match(toolState('pony', { ...tool, env: ['NO_SUCH_TOKEN_XYZ'] }, {}, on).msg, /NO_SUCH_TOKEN_XYZ is not set/);

  const notion = { kind: 'plugin', id: 'notion@m', marketplace: 'o/r', connector: 'mcp.notion.com' };
  assert.match(toolState('notion', notion, {}, ctx({ mcp: 'claude.ai Notion: https://mcp.notion.com/mcp - ✔' })).msg, /claude.ai connector/);
  assert.equal(toolState('notion', notion, {}, ctx()).ok, true); // fast check: connectors left to doctor
  assert.equal(toolState('notion', notion, {}, ctx({ mcp: '' })).actions[0].run, 'claude plugin install notion --marketplace o/r');
});

test('folder: an Obsidian vault gets allowed in settings', () => {
  const vault = tmp('vault');
  const r = toolState('obsidian', { kind: 'folder', param: 'vault' }, { vault }, ctx());
  assert.equal(r.ok, false);
  const s = {};
  r.actions[0].settings(s);
  assert.deepEqual(s.permissions.additionalDirectories, [vault]);
  assert.equal(toolState('obsidian', { kind: 'folder', param: 'vault' }, { vault }, ctx({ settings: s })).ok, true);
  assert.match(toolState('obsidian', { kind: 'folder', param: 'vault' }, {}, ctx()).msg, /no vault folder/);
});

test('plan installs a shared plugin once (jira + confluence)', () => {
  const results = ['jira', 'confluence'].map((id) => toolState(id, catalog.tools[id], {}, ctx({ mcp: '' })));
  assert.equal(plan(results).filter((a) => a.run?.startsWith('claude plugin install atlassian')).length, 1);
  assert.deepEqual(plan(results, ['nothing']), []);
});

test('checks: attribution and conventions import, then the session context', () => {
  write(path.join(profileDir, 'conventions.md'), '# mine');
  write(path.join(claude, 'CLAUDE.md'), '@RTK.md');
  const profile = { language: 'fr', tools: { caveman: {} } }; // no commits key: defaults apply
  const results = checks(profile, catalog);
  const byArea = Object.fromEntries(results.map((r) => [r.area, r]));
  assert.equal(byArea.commits.ok, false);
  assert.equal(byArea.conventions.ok, false);
  assert.match(byArea.conventions.actions[0].content, /^@RTK\.md\n@.*conventions\.md\n$/);

  const text = sessionContext(profile, catalog, results);
  assert.match(text, /language \(fr\)/);
  assert.match(text, /caveman mode is ON/);
  assert.match(text, /full, normal prose for: code reviews/);
  assert.match(text, /commits: Claude still adds/);
  assert.match(text, /Conventional Commits on one line, no body, no trailer/);
});

test('commit defaults: attribution checked unless the profile turns it on, style can be changed or turned off', () => {
  const areas = (p) => checks(p, catalog).map((r) => r.area);
  assert.ok(areas({ tools: {} }).includes('commits'));
  assert.ok(!areas({ tools: {}, commits: { attribution: true } }).includes('commits'));
  const text = (commits) => sessionContext({ tools: {}, commits }, catalog, []);
  assert.match(text({ style: 'conventional-body' }), /A short body explaining why/);
  assert.doesNotMatch(text({ style: 'none' }), /Commit messages/);
});

test('parseCommit reads type, scope and breaking changes', () => {
  assert.deepEqual(parseCommit('feat(preview): mask secrets'), { type: 'feat', scope: 'preview', breaking: false, desc: 'mask secrets' });
  assert.equal(parseCommit('fix!: drop the old flag').breaking, true);
  assert.equal(parseCommit('refactor: x', 'BREAKING CHANGE: config moved').breaking, true);
  assert.equal(parseCommit('Update README.md'), null);
});

test('nextVersion: feat minor, fix patch, breaking major except before 1.0', () => {
  const types = catalog.git.commitTypes;
  const c = (type, breaking = false) => ({ type, breaking });
  assert.deepEqual(nextVersion('0.7.0', [c('fix'), c('feat'), c('docs')], types), { bump: 'minor', version: '0.8.0' });
  assert.deepEqual(nextVersion('0.1.0', [c('fix'), c('perf')], types), { bump: 'patch', version: '0.1.1' });
  assert.deepEqual(nextVersion('0.4.1', [c('feat', true)], types), { bump: 'minor', version: '0.5.0' });
  assert.deepEqual(nextVersion('1.4.1', [c('feat', true)], types), { bump: 'major', version: '2.0.0' });
  assert.deepEqual(nextVersion('1.0.0', [c('docs'), c('ci')], types), { bump: null, version: '1.0.0' });
  assert.deepEqual(nextVersion(null, [c('feat')], types), { bump: 'minor', version: '0.1.0' });
  assert.ok(newer('0.10.0', '0.9.3') && !newer('0.6.0', '0.6.0') && newer('0.1.0', null));
});

test('repoInfo on a real repo: commits since the tag, release commits skipped, untagged changelog spotted', () => {
  const dir = tmp('repo');
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { stdio: 'pipe' });
  g('init', '-q');
  g('remote', 'add', 'origin', 'git@github.com:me/x.git');
  g('commit', '-q', '--allow-empty', '-m', 'feat: first');
  g('tag', 'v0.1.0');
  for (const m of ['fix: crash on empty input', 'docs: explain', 'chore: release 0.1.1', 'Update README.md']) g('commit', '-q', '--allow-empty', '-m', m);
  write(path.join(dir, 'CHANGELOG.md'), '# Changelog\n\n## 0.1.1 (2026-11-30)\n');
  const info = repoInfo(dir, catalog.git);
  assert.equal(info.host, 'github');
  assert.equal(info.tag, 'v0.1.0');
  assert.deepEqual(info.commits.map((c) => c.subject), ['Update README.md', 'docs: explain', 'fix: crash on empty input']);
  assert.equal(info.version, '0.1.1');
  assert.equal(info.untagged, '0.1.1');
  const text = gitContext(info, catalog.git);
  assert.match(text, /Issues go to GitHub \(gh\)/);
  assert.match(text, /never tagged/);
  assert.match(text, /next release would be v0\.1\.1 \(patch\)/);
  assert.doesNotMatch(gitContext(info, { ...catalog.git, issues: false, releases: false }), /Issues|release/);
  assert.equal(repoInfo(tmp('notgit'), catalog.git), null);
});

test('the profile adds labels and templates to the defaults', () => {
  const c = loadCatalog({ git: { labels: { macos: { color: 'c5def5' } }, issues: false } });
  assert.ok(c.git.labels.bug && c.git.labels.macos);
  assert.equal(c.git.issues, false);
  assert.ok(c.git.issueTemplates.enhancement);
});
