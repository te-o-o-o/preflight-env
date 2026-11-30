#!/usr/bin/env node
// agent-env: checks and applies the agent environment described in config.json.
// Node stdlib only: node is already required by ponytail's hooks, so it costs no new dependency.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir();
const CLAUDE = process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude');
const SETTINGS = path.join(CLAUDE, 'settings.json');
// One stable pointer to this repo, so skills and the hook never depend on where it was cloned.
const LINK = path.join(CLAUDE, 'agent-env');
const HOOK_CMD = `node "${path.join(LINK, 'bin', 'agent-env.mjs')}" session-start`;

export const readJSON = (p, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
};
const realOrNull = (p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
};
const lexists = (p) => {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
};

export function onPath(cmd) {
  const exts = process.platform === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD').split(';') : [''];
  return (process.env.PATH || '').split(path.delimiter).some((d) => d && exts.some((e) => fs.existsSync(path.join(d, cmd + e))));
}

const hookCommands = (hooks) =>
  Object.values(hooks || {})
    .flat()
    .flatMap((g) => g.hooks || [])
    .map((h) => h.command || '');

// Same lookup order as ponytail's own hooks/ponytail-config.js.
function ponytailConfigPath() {
  if (process.env.XDG_CONFIG_HOME) return path.join(process.env.XDG_CONFIG_HOME, 'ponytail', 'config.json');
  if (process.platform === 'win32') return path.join(process.env.APPDATA || HOME, 'ponytail', 'config.json');
  return path.join(HOME, '.config', 'ponytail', 'config.json');
}

function findInstalled(id) {
  const installed = readJSON(path.join(CLAUDE, 'plugins', 'installed_plugins.json'), {}).plugins || {};
  // Match on the bare name too: the same plugin can come from another marketplace (caveman via the directory).
  const name = id.split('@')[0];
  const key = installed[id] ? id : Object.keys(installed).find((k) => k.split('@')[0] === name);
  return key ? { id: key, dir: installed[key][0]?.installPath } : null;
}

// Static health of an installed plugin: files present, manifests parse, every interpreter its hooks and MCP servers call exists.
export function pluginProblems(dir) {
  if (!dir || !fs.existsSync(dir)) return ['install folder missing'];
  const out = [];
  const manifestPath = path.join(dir, '.claude-plugin', 'plugin.json');
  const manifest = fs.existsSync(manifestPath) ? readJSON(manifestPath, null) : {};
  if (!manifest) out.push('.claude-plugin/plugin.json is not valid JSON');
  const hooksPath = path.join(dir, 'hooks', 'hooks.json');
  const hooks = fs.existsSync(hooksPath) ? readJSON(hooksPath, null) : {};
  if (!hooks) out.push('hooks/hooks.json is not valid JSON');
  const mcpFile = readJSON(path.join(dir, '.mcp.json'), {});
  const mcp = { ...(mcpFile.mcpServers || mcpFile), ...(typeof manifest?.mcpServers === 'object' ? manifest.mcpServers : {}) };
  const commands = [...hookCommands(hooks?.hooks), ...Object.values(mcp).map((s) => s?.command || '')];
  for (const c of commands) {
    const bin = c.trim().split(/\s+/)[0]?.replace(/^"|"$/g, '').replaceAll('${CLAUDE_PLUGIN_ROOT}', dir);
    if (!bin) continue;
    const found = bin.includes('/') || bin.includes('\\') ? fs.existsSync(bin) : onPath(bin);
    if (!found) out.push(`needs \`${bin}\`, not found`);
  }
  const skills = path.join(dir, 'skills');
  if (fs.existsSync(skills))
    for (const s of fs.readdirSync(skills))
      if (fs.statSync(path.join(skills, s)).isDirectory() && !fs.existsSync(path.join(skills, s, 'SKILL.md'))) out.push(`skill ${s} has no SKILL.md`);
  return [...new Set(out)];
}

// Each check: { ok, area, msg, fix? }. deep = also run commands (rtk --version, plugin smoke tests).
export function checks(cfg, { deep = false } = {}) {
  const r = [];
  const add = (ok, area, msg, fix) => r.push({ ok, area, msg, fix });
  const settings = readJSON(SETTINGS, {});
  const cmds = hookCommands(settings.hooks);

  const linked = realOrNull(LINK) === realOrNull(ROOT);
  add(linked, 'install', linked ? `${LINK} points to this repo` : `${LINK} does not point to ${ROOT}`, 'agent-env install');
  const hooked = cmds.some((c) => c.includes('agent-env.mjs'));
  add(hooked, 'install', hooked ? 'session-start hook registered' : 'session-start hook missing from settings.json', 'agent-env install');

  if (cfg.rtk?.required) {
    const bin = onPath('rtk');
    add(bin, 'rtk', bin ? 'rtk on PATH' : 'rtk not found on PATH', 'install rtk, then: rtk init -g');
    const rtkHook = cmds.some((c) => /\brtk hook\b/.test(c));
    add(rtkHook, 'rtk', rtkHook ? 'rtk hook registered' : 'rtk hook missing from settings.json', 'rtk init -g');
    if (deep && bin) {
      const v = spawnSync('rtk', ['--version'], { encoding: 'utf8', timeout: 5000 });
      add(v.status === 0, 'rtk', v.status === 0 ? v.stdout.trim() : 'rtk --version failed');
    }
  }

  if (cfg.commits?.attribution === false) {
    const off = settings.attribution?.commit === '' && settings.attribution?.pr === '';
    add(off, 'commits', off ? 'Claude attribution trailers off' : 'Claude still adds Co-Authored-By / PR attribution', 'agent-env install');
  }

  if (cfg.ponytail?.level) {
    const level = process.env.PONYTAIL_DEFAULT_MODE || readJSON(ponytailConfigPath(), {}).defaultMode || 'full';
    const ok = level === cfg.ponytail.level;
    add(ok, 'ponytail', `ponytail default level: ${level}${ok ? '' : ` (want ${cfg.ponytail.level})`}`, 'agent-env install');
  }

  const enabled = settings.enabledPlugins || {};
  for (const p of cfg.plugins || []) {
    const inst = findInstalled(p.id);
    if (!inst) {
      add(!p.enabled, 'plugins', `${p.id}: not installed${p.enabled ? '' : ' (disabled in config, fine)'}`, `agent-env plugins --fix ${p.id}`);
      continue;
    }
    const isOn = enabled[inst.id] === true;
    if (isOn !== p.enabled) {
      add(false, 'plugins', `${inst.id}: ${isOn ? 'enabled' : 'disabled'}, config wants ${p.enabled ? 'enabled' : 'disabled'}`, `agent-env plugins --fix ${p.id}`);
      continue;
    }
    if (!p.enabled) {
      add(true, 'plugins', `${inst.id}: disabled, as configured`);
      continue;
    }
    const problems = pluginProblems(inst.dir);
    if (deep && p.smoke && !problems.length) {
      const [bin, ...args] = p.smoke.run;
      const s = spawnSync(bin, args, { cwd: inst.dir, input: '{}', encoding: 'utf8', timeout: 10000, env: { ...process.env, CLAUDE_PLUGIN_ROOT: inst.dir } });
      if (!(s.stdout || '').includes(p.smoke.expect)) problems.push(`smoke test failed: \`${p.smoke.run.join(' ')}\` did not print "${p.smoke.expect}"`);
    }
    add(!problems.length, 'plugins', problems.length ? `${inst.id}: ${problems.join('; ')}` : `${inst.id}: ok${deep && p.smoke ? ' (smoke test passed)' : ''}`, 'reinstall: claude plugin install ' + inst.id);
  }
  return r;
}

export function sessionContext(cfg, results) {
  const ctx = [];
  if (cfg.caveman?.default)
    ctx.push(
      'agent-env: caveman mode is ON by default. Use the caveman:caveman skill style for replies. ' +
        `Switch to full, normal prose for: ${(cfg.caveman.full_prose_for || []).join('; ')}. ` +
        'Code, commit messages and documentation are always written normally.',
    );
  const bad = results.filter((c) => !c.ok);
  if (bad.length)
    ctx.push(
      `agent-env found ${bad.length} environment problem(s):\n${bad.map((c) => `- [${c.area}] ${c.msg}`).join('\n')}\n` +
        'Mention them to the user in one line at the start of your first reply and offer to fix them with the env skill (/env).',
    );
  return ctx.join('\n\n');
}

function sessionStart(cfg) {
  // A hook must never break a session: report and exit 0 on any failure.
  try {
    const results = checks(cfg);
    const bad = results.filter((c) => !c.ok).length;
    const out = { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: sessionContext(cfg, results) } };
    if (bad) out.systemMessage = `agent-env: ${bad} problem(s), run /env`;
    process.stdout.write(JSON.stringify(out));
  } catch (e) {
    process.stdout.write(JSON.stringify({ systemMessage: `agent-env: session check crashed: ${e.message}` }));
  }
}

function doctor(cfg) {
  const results = checks(cfg, { deep: true });
  for (const c of results) console.log(`${c.ok ? 'ok  ' : 'FAIL'} [${c.area}] ${c.msg}${!c.ok && c.fix ? `\n       fix: ${c.fix}` : ''}`);
  return results.every((c) => c.ok) ? 0 : 1;
}

function install(cfg, dry) {
  const backupDir = path.join(CLAUDE, 'backups', `agent-env-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  const log = (m) => console.log(`${dry ? '[dry-run] ' : ''}${m}`);
  const backup = (p) => {
    const to = path.join(backupDir, path.relative(CLAUDE, p));
    log(`backup ${p} -> ${to}`);
    if (!dry) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.cpSync(p, to, { recursive: true, verbatimSymlinks: true });
    }
  };
  const link = (target, dest) => {
    if (realOrNull(dest) === realOrNull(target)) return;
    if (lexists(dest)) {
      backup(dest);
      if (!dry) fs.rmSync(dest, { recursive: true, force: true });
    }
    log(`link ${dest} -> ${target}`);
    if (dry) return;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    // 'junction' lets Windows link folders without admin rights; ignored elsewhere.
    fs.symlinkSync(target, dest, fs.statSync(target).isDirectory() ? 'junction' : 'file');
  };

  link(ROOT, LINK);
  for (const f of fs.readdirSync(path.join(ROOT, 'global'))) link(path.join(ROOT, 'global', f), path.join(CLAUDE, f));
  for (const s of fs.readdirSync(path.join(ROOT, 'skills'))) link(path.join(ROOT, 'skills', s), path.join(CLAUDE, 'skills', s));

  const settings = readJSON(SETTINGS, {});
  const before = JSON.stringify(settings);
  if (!hookCommands(settings.hooks).some((c) => c.includes('agent-env.mjs'))) {
    log('settings.json: add SessionStart hook');
    settings.hooks ??= {};
    (settings.hooks.SessionStart ??= []).push({ matcher: 'startup|resume|clear|compact', hooks: [{ type: 'command', command: HOOK_CMD, timeout: 10 }] });
  }
  if (cfg.commits?.attribution === false && !(settings.attribution?.commit === '' && settings.attribution?.pr === '')) {
    log('settings.json: turn off commit and PR attribution');
    settings.attribution = { ...settings.attribution, commit: '', pr: '' };
  }
  if (JSON.stringify(settings) !== before) {
    if (fs.existsSync(SETTINGS)) backup(SETTINGS);
    if (!dry) fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2) + '\n');
  }

  if (cfg.ponytail?.level) {
    const p = ponytailConfigPath();
    const pc = readJSON(p, {});
    if (pc.defaultMode !== cfg.ponytail.level) {
      log(`ponytail: default level -> ${cfg.ponytail.level} (${p})`);
      if (!dry) {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, JSON.stringify({ ...pc, defaultMode: cfg.ponytail.level }, null, 2) + '\n');
      }
    }
  }
  return plugins(cfg, { fix: false, ids: [] });
}

function plugins(cfg, { fix, ids }) {
  const enabled = readJSON(SETTINGS, {}).enabledPlugins || {};
  const todo = [];
  for (const p of cfg.plugins || []) {
    if (ids.length && !ids.includes(p.id)) continue;
    const inst = findInstalled(p.id);
    const name = p.id.split('@')[0];
    if (!inst && p.enabled) todo.push(p.marketplace ? ['plugin', 'install', name, '--marketplace', p.marketplace] : ['plugin', 'install', p.id]);
    else if (inst && (enabled[inst.id] === true) !== p.enabled) todo.push(['plugin', p.enabled ? 'enable' : 'disable', inst.id]);
  }
  if (!todo.length) {
    console.log('plugins: nothing to do');
    return 0;
  }
  for (const args of todo) {
    console.log(`${fix ? 'run' : 'todo'}: claude ${args.join(' ')}`);
    if (fix && spawnSync('claude', args, { stdio: 'inherit' }).status !== 0) return 1;
  }
  if (!fix) console.log('apply with: agent-env plugins --fix [plugin-id...]');
  return fix ? 0 : 1;
}

// --- audit: does a project follow the templates? ---

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

// `## ` headings outside code fences; placeholder headings ({{...}}) are not requirements.
export function headings(md) {
  let fence = false;
  const out = [];
  for (const line of md.split(/\r?\n/)) {
    if (line.startsWith('```')) fence = !fence;
    else if (!fence && line.startsWith('## ') && !line.includes('{{')) out.push(line.slice(3).trim());
  }
  return out;
}

export function audit(dir, cfg) {
  const issues = [];
  const tdir = path.join(ROOT, 'templates');
  const tfiles = walk(tdir).map((f) => path.relative(tdir, f).split(path.sep).join('/'));
  const read = (p) => fs.readFileSync(p, 'utf8');
  for (const rel of [...tfiles, ...(cfg.audit?.extra || [])]) {
    const found = rel.split('|').find((a) => fs.existsSync(path.join(dir, a)));
    if (!found) {
      issues.push(`missing ${rel.replaceAll('|', ' or ')}`);
      continue;
    }
    if (found.endsWith('.md') && tfiles.includes(found)) {
      const have = headings(read(path.join(dir, found)));
      const missing = headings(read(path.join(tdir, found))).filter((h) => !have.includes(h));
      if (missing.length) issues.push(`${found}: missing sections: ${missing.join(', ')}`);
    }
  }
  // French twins should keep the same shape as the original.
  for (const fr of tfiles.filter((f) => f.endsWith('.fr.md'))) {
    const en = fr.replace(/\.fr\.md$/, '.md');
    if (!fs.existsSync(path.join(dir, fr)) || !fs.existsSync(path.join(dir, en))) continue;
    const [a, b] = [en, fr].map((f) => headings(read(path.join(dir, f))).length);
    if (a !== b) issues.push(`${fr}: ${b} sections vs ${a} in ${en}, twins out of sync?`);
  }
  const changelog = path.join(dir, 'CHANGELOG.md');
  if (fs.existsSync(changelog)) {
    const bad = headings(read(changelog)).filter((h) => !/^(\d+\.\d+\.\d+ \((\d{4}-\d{2}-\d{2}|unreleased)\)|unreleased)$/i.test(h));
    if (bad.length) issues.push(`CHANGELOG.md: headings not "X.Y.Z (YYYY-MM-DD)" or "Unreleased": ${bad.join(', ')}`);
  }
  const license = path.join(dir, 'LICENSE');
  if (fs.existsSync(license)) {
    const text = read(license);
    if (!text.startsWith('MIT License')) issues.push('LICENSE: not MIT');
    if (cfg.author && !text.includes(cfg.author)) issues.push(`LICENSE: copyright holder is not "${cfg.author}"`);
  }
  return issues;
}

function auditCmd(cfg, target, all) {
  const dir = path.resolve(target || '.');
  const projects = all
    ? fs
        .readdirSync(dir)
        .map((d) => path.join(dir, d))
        .filter((d) => fs.existsSync(path.join(d, '.git')))
    : [dir];
  let bad = 0;
  for (const p of projects) {
    const issues = audit(p, cfg);
    bad += issues.length ? 1 : 0;
    console.log(`${issues.length ? 'FAIL' : 'ok  '} ${p}${issues.map((i) => `\n       - ${i}`).join('')}`);
  }
  return bad ? 1 : 0;
}

const USAGE = `agent-env <command>
  doctor                     check everything, run plugin smoke tests
  install [--dry-run]        link global files and skills into ~/.claude, apply settings
  plugins [--fix] [id...]    list (or install/enable) plugins that differ from config.json
  audit [dir] [--all]        check a project (or every git repo under dir) against templates/
  session-start              SessionStart hook output (JSON)`;

if (process.argv[1] && realOrNull(process.argv[1]) === realOrNull(fileURLToPath(import.meta.url))) {
  const [cmd, ...rest] = process.argv.slice(2);
  const flags = new Set(rest.filter((a) => a.startsWith('--')));
  const args = rest.filter((a) => !a.startsWith('--'));
  const cfg = readJSON(path.join(ROOT, 'config.json'), null);
  if (!cfg) {
    console.error(`agent-env: cannot read ${path.join(ROOT, 'config.json')}`);
    process.exit(cmd === 'session-start' ? 0 : 2);
  }
  const run = {
    doctor: () => doctor(cfg),
    install: () => install(cfg, flags.has('--dry-run')),
    plugins: () => plugins(cfg, { fix: flags.has('--fix'), ids: args }),
    audit: () => auditCmd(cfg, args[0], flags.has('--all')),
    'session-start': () => sessionStart(cfg) ?? 0,
  }[cmd];
  if (!run) {
    console.log(USAGE);
    process.exit(cmd ? 2 : 0);
  }
  process.exitCode = run();
}
