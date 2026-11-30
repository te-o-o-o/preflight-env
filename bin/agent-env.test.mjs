// Run: node --test bin/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// CLAUDE_CONFIG_DIR is read at import time: point it at a fake ~/.claude first.
const claude = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-env-claude-'));
process.env.CLAUDE_CONFIG_DIR = claude;
const { ROOT, headings, audit, pluginProblems, checks, sessionContext } = await import('./agent-env.mjs');

const write = (p, s) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, s);
};

test('headings skips code fences and placeholders', () => {
  assert.deepEqual(headings('## A\n```\n## not\n```\n## {{version}}\n## B'), ['A', 'B']);
});

test('a project copied from the templates passes the audit', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-env-proj-'));
  fs.cpSync(path.join(ROOT, 'templates'), dir, { recursive: true });
  write(path.join(dir, 'LICENSE'), 'MIT License\n\nCopyright (c) 2026 Me\n');
  write(path.join(dir, '.github/workflows/ci.yml'), '');
  write(path.join(dir, '.github/workflows/release.yml'), '');
  const cfg = { author: 'Me', audit: { extra: ['.github/workflows/test.yml|.github/workflows/ci.yml', '.github/workflows/release.yml'] } };
  assert.deepEqual(audit(dir, cfg), []);

  fs.rmSync(path.join(dir, 'docs/notes.fr.md'));
  write(path.join(dir, 'README.md'), '## Features\n## Install\n## Extra\n');
  write(path.join(dir, 'CHANGELOG.md'), '## 1.0.0\n');
  const issues = audit(dir, { ...cfg, author: 'Someone else' }).join('\n');
  for (const want of ['missing docs/notes.fr.md', 'README.md: missing sections: Usage', 'twins out of sync', 'CHANGELOG.md: headings', 'copyright holder'])
    assert.match(issues, new RegExp(want));
});

test('pluginProblems spots a missing interpreter and a skill without SKILL.md', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-env-plugin-'));
  write(path.join(dir, 'hooks/hooks.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'no-such-interpreter-xyz run.js' }] }] } }));
  fs.mkdirSync(path.join(dir, 'skills/empty'), { recursive: true });
  assert.deepEqual(pluginProblems(dir), ['needs `no-such-interpreter-xyz`, not found', 'skill empty has no SKILL.md']);
  assert.deepEqual(pluginProblems(path.join(dir, 'nope')), ['install folder missing']);
});

test('checks: plugin smoke test, enabled state, missing plugin', () => {
  const plug = path.join(claude, 'plugins/cache/x/pony/1.0.0');
  write(path.join(plug, 'hooks/activate.js'), 'console.log("PONY ACTIVE")');
  write(path.join(claude, 'plugins/installed_plugins.json'), JSON.stringify({ plugins: { 'pony@x': [{ installPath: plug }] } }));
  write(path.join(claude, 'settings.json'), JSON.stringify({ enabledPlugins: { 'pony@x': true } }));
  const cfg = {
    plugins: [
      { id: 'pony@y', enabled: true, smoke: { run: [process.execPath, 'hooks/activate.js'], expect: 'PONY ACTIVE' } },
      { id: 'gone@z', enabled: true },
      { id: 'optional@z', enabled: false },
    ],
  };
  const byMsg = (r) => Object.fromEntries(r.filter((c) => c.area === 'plugins').map((c) => [c.msg, c.ok]));
  assert.deepEqual(byMsg(checks(cfg, { deep: true })), {
    'pony@x: ok (smoke test passed)': true, // found by bare name though the marketplace differs
    'gone@z: not installed': false,
    'optional@z: not installed (disabled in config, fine)': true,
  });
  cfg.plugins[0].smoke.expect = 'something else';
  assert.match(Object.keys(byMsg(checks(cfg, { deep: true })))[0], /smoke test failed/);
});

test('session context carries the caveman rule and the problems', () => {
  const ctx = sessionContext({ caveman: { default: true, full_prose_for: ['reviews'] } }, [{ ok: false, area: 'rtk', msg: 'rtk not found' }]);
  assert.match(ctx, /caveman mode is ON/);
  assert.match(ctx, /full, normal prose for: reviews/);
  assert.match(ctx, /\[rtk\] rtk not found/);
  assert.equal(sessionContext({}, []), '');
});
