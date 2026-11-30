#!/usr/bin/env node
// preflight-env: sets up and checks a Claude Code environment from catalog.json (the tools it knows)
// and the user's profile (the tools they picked). Node stdlib only: plugins such as ponytail already
// need node, and a session hook must start fast with no build step.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = os.homedir();
const OS = process.platform; // darwin | linux | win32: the keys of every `install` map
const CLAUDE = process.env.CLAUDE_CONFIG_DIR || path.join(HOME, '.claude');
const SETTINGS = path.join(CLAUDE, 'settings.json');
const CLAUDE_MD = path.join(CLAUDE, 'CLAUDE.md');

const configHome = () => process.env.XDG_CONFIG_HOME || (OS === 'win32' ? process.env.APPDATA || HOME : path.join(HOME, '.config'));
// The profile lives outside the plugin: the plugin cache is replaced on every update, the profile is the user's (and can be a git repo).
export const PROFILE = process.env.PREFLIGHT_PROFILE || path.join(configHome(), 'preflight-env');

export const readJSON = (p, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
};
const expandHome = (p) => (p?.startsWith('~') ? path.join(HOME, p.slice(1)) : p);
const tilde = (p) => (p.startsWith(HOME) ? '~' + p.slice(HOME.length).split(path.sep).join('/') : p);

export function onPath(cmd) {
  const exts = OS === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD').split(';') : [''];
  return (process.env.PATH || '').split(path.delimiter).some((d) => d && exts.some((e) => fs.existsSync(path.join(d, cmd + e))));
}

const hookCommands = (hooks) =>
  Object.values(hooks || {})
    .flat()
    .flatMap((g) => g.hooks || [])
    .map((h) => h.command || '');

export const loadProfile = () => readJSON(path.join(PROFILE, 'config.json'), null);
export function loadCatalog(profile) {
  const c = readJSON(path.join(ROOT, 'catalog.json'), { questions: [], tools: {}, git: {} });
  const g = profile?.git || {};
  // The profile adds labels, commit types and issue templates to the defaults rather than replacing them.
  const git = {
    ...c.git,
    ...g,
    labels: { ...c.git?.labels, ...g.labels },
    commitTypes: { ...c.git?.commitTypes, ...g.commitTypes },
    issueTemplates: { ...c.git?.issueTemplates, ...g.issueTemplates },
  };
  return { ...c, git, tools: { ...c.tools, ...(profile?.catalog || {}) } };
}

// Same lookup order as ponytail's own hooks/ponytail-config.js.
const ponytailConfigPath = () => path.join(configHome(), 'ponytail', 'config.json');

function findInstalled(id) {
  const installed = readJSON(path.join(CLAUDE, 'plugins', 'installed_plugins.json'), {}).plugins || {};
  // Match on the bare name too: a plugin can come from another marketplace than the catalog's (caveman via the plugin directory).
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
  for (const c of [...hookCommands(hooks?.hooks), ...Object.values(mcp).map((s) => s?.command || '')]) {
    const bin = c.trim().split(/\s+/)[0]?.replace(/^"|"$/g, '').replaceAll('${CLAUDE_PLUGIN_ROOT}', dir);
    if (bin && !(bin.includes('/') || bin.includes('\\') ? fs.existsSync(bin) : onPath(bin))) out.push(`needs \`${bin}\`, not found`);
  }
  const skills = path.join(dir, 'skills');
  if (fs.existsSync(skills))
    for (const s of fs.readdirSync(skills))
      if (fs.statSync(path.join(skills, s)).isDirectory() && !fs.existsSync(path.join(skills, s, 'SKILL.md'))) out.push(`skill ${s} has no SKILL.md`);
  return [...new Set(out)];
}

// An install hint is either a command (run by `apply`) or a URL (shown to the user).
const installAction = (hint, what) =>
  !hint ? { manual: `install ${what} (no known command for ${OS})` } : /^https?:/.test(hint) ? { manual: `install ${what}: ${hint}` } : { run: hint };

// State of one picked tool. Each result: { area, ok, msg, actions }. Actions: { run } (shell command from the catalog),
// { manual } (the user does it: logins, tokens), { settings, desc } (a change to settings.json), { file, content, desc }.
export function toolState(id, tool, params, ctx) {
  const res = (ok, msg, actions = []) => ({ area: id, ok, msg: `${tool.label || id}: ${msg}`, actions });
  if (!tool) return { area: id, ok: false, msg: `${id}: not in the catalog`, actions: [] };
  const needsProblems = [];
  const needsActions = [];
  for (const n of tool.needs || []) {
    const bin = typeof n === 'string' ? n : n.bin;
    if (onPath(bin)) continue;
    needsProblems.push(`needs \`${bin}\` on PATH${n.why ? ` (${n.why})` : ''}`);
    needsActions.push(installAction(n.install?.[OS], bin));
  }

  if (tool.kind === 'cli') {
    if (!onPath(tool.bin)) {
      const actions = [installAction(tool.install?.[OS], tool.bin), ...(tool.setup ? [{ run: tool.setup }] : []), ...(tool.auth ? [{ manual: `log in: ! ${tool.auth}` }] : [])];
      return res(false, `\`${tool.bin}\` not installed${tool.fallback ? ` (if it cannot be installed: ${tool.fallback})` : ''}`, actions);
    }
    const problems = [...needsProblems];
    const actions = [...needsActions];
    if (tool.hook && !hookCommands(ctx.settings.hooks).some((c) => c.includes(tool.hook))) {
      problems.push(`its hook is missing from settings.json`);
      actions.push({ run: tool.setup });
    }
    let version = '';
    if (ctx.deep) {
      const v = spawnSync(tool.bin, ['--version'], { encoding: 'utf8', timeout: 5000, shell: OS === 'win32' });
      if (v.status !== 0) problems.push(`\`${tool.bin} --version\` failed`);
      else version = ` (${v.stdout.trim().split('\n')[0]})`;
    }
    return res(!problems.length, problems.length ? problems.join('; ') : `ok${version}`, actions);
  }

  if (tool.kind === 'plugin') {
    const inst = findInstalled(tool.id);
    if (!inst) {
      if (tool.connector && ctx.mcp?.includes(tool.connector)) return res(true, 'available through a claude.ai connector');
      // Connectors are only known from `claude mcp list` (seconds): the fast session check leaves them to doctor.
      if (tool.connector && ctx.mcp == null) return res(true, 'not installed as a plugin, connector not checked (run doctor)');
      const name = tool.id.split('@')[0];
      return res(false, 'not installed', [
        { run: tool.marketplace ? `claude plugin install ${name} --marketplace ${tool.marketplace}` : `claude plugin install ${tool.id}` },
        ...(tool.auth ? [{ manual: `connect it: ${tool.auth}` }] : []),
        { manual: 'restart Claude Code to load new plugins' },
      ]);
    }
    if (ctx.settings.enabledPlugins?.[inst.id] !== true) return res(false, `${inst.id} is installed but disabled`, [{ run: `claude plugin enable ${inst.id}` }]);
    const problems = [...pluginProblems(inst.dir), ...needsProblems];
    const actions = [...needsActions];
    for (const e of tool.env || [])
      if (!process.env[e]) {
        problems.push(`environment variable ${e} is not set`);
        actions.push({ manual: `set ${e} in your shell profile (never paste it in the chat), then restart Claude Code` });
      }
    if (ctx.deep && tool.smoke && !problems.length) {
      const [bin, ...args] = tool.smoke.run;
      const s = spawnSync(bin, args, { cwd: inst.dir, input: '{}', encoding: 'utf8', timeout: 10000, env: { ...process.env, CLAUDE_PLUGIN_ROOT: inst.dir } });
      if (!(s.stdout || '').includes(tool.smoke.expect)) problems.push(`smoke test failed: \`${tool.smoke.run.join(' ')}\` did not print "${tool.smoke.expect}"`);
    }
    // ponytail keeps its default level in its own config file; we only make it match the profile.
    if (id === 'ponytail' && params.level) {
      const p = ponytailConfigPath();
      const level = process.env.PONYTAIL_DEFAULT_MODE || readJSON(p, {}).defaultMode || 'full';
      if (level !== params.level) {
        problems.push(`default level is ${level}, profile wants ${params.level}`);
        if (process.env.PONYTAIL_DEFAULT_MODE) actions.push({ manual: `PONYTAIL_DEFAULT_MODE=${level} overrides the config file: change or remove it` });
        else actions.push({ file: p, content: JSON.stringify({ ...readJSON(p, {}), defaultMode: params.level }, null, 2) + '\n', desc: `ponytail default level -> ${params.level}` });
      }
    }
    if (!problems.length) return res(true, `ok${ctx.deep && tool.smoke ? ' (smoke test passed)' : ''}`);
    return res(false, problems.join('; '), actions.length ? actions : [{ manual: `reinstall: claude plugin install ${inst.id}` }]);
  }

  if (tool.kind === 'folder') {
    const dir = expandHome(params[tool.param]);
    if (!dir) return res(false, `no ${tool.param} folder in the profile`, [{ manual: `run /preflight to set the ${tool.param} folder` }]);
    if (!fs.existsSync(dir)) return res(false, `${dir} does not exist`, [{ manual: `fix the ${tool.param} folder in ${path.join(PROFILE, 'config.json')}` }]);
    const dirs = ctx.settings.permissions?.additionalDirectories || [];
    if (dirs.some((d) => path.resolve(expandHome(d)) === path.resolve(dir))) return res(true, `${tilde(dir)} readable by Claude`);
    return res(false, `${tilde(dir)} not readable by Claude yet`, [
      { settings: (s) => ((s.permissions ??= {}).additionalDirectories ??= []).push(dir), desc: `allow ${tilde(dir)} in permissions.additionalDirectories` },
    ]);
  }
  return res(false, `unknown kind "${tool.kind}"`);
}

export function checks(profile, catalog, { deep = false } = {}) {
  const settings = readJSON(SETTINGS, {});
  let mcp = null;
  if (deep) {
    const r = spawnSync('claude', ['mcp', 'list'], { encoding: 'utf8', timeout: 60000, shell: OS === 'win32' });
    mcp = r.stdout || '';
  }
  const ctx = { settings, mcp, deep };
  const out = Object.entries(profile.tools || {}).map(([id, params]) => toolState(id, catalog.tools[id], { ...catalog.tools[id]?.defaults, ...params }, ctx));

  // No Claude trailer on commits or PRs unless the profile asks for one: commits belong to their author.
  if ((profile.commits?.attribution ?? false) === false) {
    const off = settings.attribution?.commit === '' && settings.attribution?.pr === '';
    out.push({
      area: 'commits',
      ok: off,
      msg: off ? 'commits: no Claude attribution trailers' : 'commits: Claude still adds Co-Authored-By / PR attribution',
      actions: off ? [] : [{ settings: (s) => (s.attribution = { ...s.attribution, commit: '', pr: '' }), desc: 'turn off commit and PR attribution' }],
    });
  }
  const conventions = path.join(PROFILE, 'conventions.md');
  if (fs.existsSync(conventions)) {
    // Imported from ~/.claude/CLAUDE.md rather than injected by the hook: no size cap, and the user can see where it comes from.
    const line = `@${tilde(conventions)}`;
    const md = fs.existsSync(CLAUDE_MD) ? fs.readFileSync(CLAUDE_MD, 'utf8') : '';
    const ok = md.split(/\r?\n/).includes(line);
    out.push({
      area: 'conventions',
      ok,
      msg: ok ? 'conventions: loaded in every session' : `conventions: ${tilde(CLAUDE_MD)} does not import ${tilde(conventions)}`,
      actions: ok ? [] : [{ file: CLAUDE_MD, content: md + (md && !md.endsWith('\n') ? '\n' : '') + line + '\n', desc: `import the profile conventions from ${tilde(CLAUDE_MD)}` }],
    });
  }
  return out;
}

export function sessionContext(profile, catalog, results, repo = null) {
  const ctx = [];
  if (profile.language) ctx.push(`preflight-env: talk to the user in their language (${profile.language}).`);
  if (profile.level === 'beginner') ctx.push('preflight-env: the user is new to coding with Claude: explain new terms in one short sentence, propose before doing anything risky.');
  if (profile.tools?.caveman) {
    const prose = { ...catalog.tools.caveman?.defaults, ...profile.tools.caveman }.full_prose_for || [];
    ctx.push(
      'preflight-env: caveman mode is ON by default. Use the caveman:caveman skill style for replies. ' +
        `Switch to full, normal prose for: ${prose.join('; ')}. Code, commit messages and documentation are always written normally.`,
    );
  }
  // A commit format by default for everyone; "none" leaves it to the user's own conventions.
  const style = profile.commits?.style ?? 'conventional';
  if (style !== 'none' && catalog.commitStyles?.[style]) ctx.push(`preflight-env: ${catalog.commitStyles[style]}`);
  if (repo) ctx.push(gitContext(repo, catalog.git));
  const bad = results.filter((c) => !c.ok);
  if (bad.length)
    ctx.push(
      `preflight-env found ${bad.length} environment problem(s):\n${bad.map((c) => `- ${c.msg}`).join('\n')}\n` +
        'Mention them to the user in one line at the start of your first reply and offer to fix them with /preflight.',
    );
  return ctx.filter(Boolean).join('\n\n');
}

function sessionStart() {
  // A hook must never break a session: report and exit 0 on any failure.
  try {
    const profile = loadProfile();
    if (!profile) {
      const additionalContext = 'preflight-env is installed but this machine has no profile yet. In your first reply, offer to run /preflight to set up the environment.';
      return void process.stdout.write(JSON.stringify({ systemMessage: 'preflight-env: not set up yet, run /preflight', hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } }));
    }
    const catalog = loadCatalog(profile);
    const results = checks(profile, catalog);
    // git is local and fast (~20 ms): the one subprocess the hook allows itself.
    const repo = repoInfo(process.env.CLAUDE_PROJECT_DIR || process.cwd(), catalog.git);
    const bad = results.filter((c) => !c.ok).length;
    const out = { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: sessionContext(profile, catalog, results, repo) } };
    if (bad) out.systemMessage = `preflight-env: ${bad} problem(s), run /preflight doctor`;
    process.stdout.write(JSON.stringify(out));
  } catch (e) {
    process.stdout.write(JSON.stringify({ systemMessage: `preflight-env: session check crashed: ${e.message}` }));
  }
}

// --- git: commits, releases, labels ---

const git = (dir, args) => {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 5000 });
  return r.status === 0 ? r.stdout.trim() : null;
};

export function parseCommit(subject, body = '') {
  const m = /^(\w+)(?:\(([^)]+)\))?(!)?: (.+)$/.exec(subject);
  return m ? { type: m[1], scope: m[2] || null, breaking: !!m[3] || /^BREAKING[ -]CHANGE:/m.test(body), desc: m[4] } : null;
}

const RANK = { patch: 1, minor: 2, major: 3 };
export function newer(a, b) {
  if (!b) return true;
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  const d = x.map((n, i) => n - y[i]).find((n) => n !== 0);
  return d > 0;
}
// Semver, with the 0.x rule the author's projects follow: before 1.0 a breaking change only bumps the minor.
export function nextVersion(current, commits, types) {
  let bump = null;
  for (const c of commits) {
    const b = c.breaking ? 'major' : types[c.type]?.bump;
    if (b && (!bump || RANK[b] > RANK[bump])) bump = b;
  }
  if (!bump) return { bump: null, version: current };
  if (!current) return { bump, version: '0.1.0' };
  let [x, y, z] = current.split('.').map(Number);
  if (bump === 'major' && x === 0) bump = 'minor';
  const version = bump === 'major' ? `${x + 1}.0.0` : bump === 'minor' ? `${x}.${y + 1}.0` : `${x}.${y}.${z + 1}`;
  return { bump, version };
}

export function repoInfo(dir, gitCfg) {
  if (git(dir, ['rev-parse', '--is-inside-work-tree']) !== 'true') return null;
  const remote = git(dir, ['remote', 'get-url', 'origin']) || '';
  const host = /github\.com/.test(remote) ? 'github' : /gitlab/.test(remote) ? 'gitlab' : remote ? 'other' : 'none';
  const prefix = (gitCfg.tag || 'v{version}').split('{version}')[0];
  const tag = git(dir, ['describe', '--tags', '--abbrev=0', '--match', `${prefix}[0-9]*`]);
  const log = git(dir, ['log', '--no-merges', '--format=%s%x1f%b%x1e', ...(tag ? [`${tag}..HEAD`] : [])]) || '';
  const commits = log
    .split('\x1e')
    .map((e) => e.trim())
    .filter(Boolean)
    .map((e) => {
      const [subject, body = ''] = e.split('\x1f');
      return { subject, ...(parseCommit(subject, body) || { type: null }) };
    })
    .filter((c) => !/^chore: release /.test(c.subject));
  const current = tag ? tag.slice(prefix.length) : null;
  // A CHANGELOG already dated past the last tag means a release was prepared but never tagged.
  const changelog = path.join(dir, 'CHANGELOG.md');
  const documented = fs.existsSync(changelog) ? /^## (\d+\.\d+\.\d+) \(\d{4}-\d{2}-\d{2}\)/m.exec(fs.readFileSync(changelog, 'utf8'))?.[1] : null;
  const untagged = documented && newer(documented, current) ? documented : null;
  return { host, remote, tag, current, commits, untagged, ...nextVersion(current, commits, gitCfg.commitTypes || {}) };
}

function releaseCmd(catalog, dir) {
  const info = repoInfo(dir, catalog.git);
  if (!info) return void console.log(`${dir} is not a git repository`) ?? 1;
  const tagOf = (v) => (catalog.git.tag || 'v{version}').replace('{version}', v);
  console.log(`last tag: ${info.tag || 'none'} · ${info.commits.length} commit(s) since · host: ${info.host}`);
  if (info.untagged)
    console.log(`warning: CHANGELOG.md has ${info.untagged} dated, but there is no ${tagOf(info.untagged)} tag: tag the release commit first`);
  if (!info.bump) return void console.log('next: nothing to release (no feat, fix, perf or breaking change since the last tag)');
  const count = (t) => info.commits.filter((c) => c.type === t).length;
  const counts = Object.keys(catalog.git.commitTypes).filter(count).map((t) => `${count(t)} ${t}`).join(', ');
  console.log(`next: ${tagOf(info.version)} (${info.bump}: ${counts}${info.commits.some((c) => c.breaking) ? ', breaking' : ''})`);
  const sections = {};
  for (const c of info.commits) {
    const section = c.breaking ? 'Changed' : catalog.git.commitTypes[c.type]?.changelog;
    if (section) (sections[section] ??= []).push(`- ${c.desc}${c.breaking ? ' (breaking)' : ''}`);
  }
  const order = ['Added', 'Changed', 'Fixed'];
  const rank = (k) => (order.includes(k) ? order.indexOf(k) : order.length);
  console.log(`\nchangelog draft:\n${Object.entries(sections)
    .sort(([a], [b]) => rank(a) - rank(b)).map(([k, v]) => `### ${k}\n\n${v.join('\n')}`).join('\n\n')}`);
  const odd = info.commits.filter((c) => !c.type);
  if (odd.length) console.log(`\nnot conventional, left out:\n${odd.map((c) => `- ${c.subject}`).join('\n')}`);
  return 0;
}

function labelsCmd(catalog, dir, fix) {
  const info = repoInfo(dir, catalog.git);
  if (!info || !['github', 'gitlab'].includes(info.host)) return void console.log('labels: needs a GitHub or GitLab origin') ?? 1;
  const [bin, list] = info.host === 'github' ? ['gh', ['label', 'list', '--json', 'name', '--limit', '500']] : ['glab', ['label', 'list', '--output', 'json']];
  const r = spawnSync(bin, list, { cwd: dir, encoding: 'utf8', timeout: 30000, shell: OS === 'win32' });
  if (r.status !== 0) return void console.log(`labels: \`${bin} ${list.join(' ')}\` failed: ${(r.stderr || '').trim()}`) ?? 1;
  const have = new Set(JSON.parse(r.stdout || '[]').map((l) => l.name));
  const missing = Object.entries(catalog.git.labels || {}).filter(([name]) => !have.has(name));
  if (!missing.length) return void console.log(`labels: all ${have.size} present`) ?? 0;
  let failed = 0;
  for (const [name, l] of missing) {
    // gh takes a bare hex colour, glab wants the leading #.
    const args =
      info.host === 'github'
        ? ['label', 'create', name, '--color', l.color, '--description', l.description || '']
        : ['label', 'create', '--name', name, '--color', `#${l.color}`, '--description', l.description || ''];
    console.log(`${fix ? 'create' : 'missing'}: ${name}`);
    if (fix && spawnSync(bin, args, { cwd: dir, stdio: 'inherit', shell: OS === 'win32' }).status !== 0) failed++;
  }
  if (!fix) console.log('create them with: preflight labels --fix');
  return failed || !fix ? 1 : 0;
}

// What the session should know about the repo it starts in: where issues go, whether a release is due.
export function gitContext(info, gitCfg) {
  if (!info) return '';
  const tracker = { github: 'GitHub (gh)', gitlab: 'GitLab (glab)' }[info.host];
  const out = [];
  if (tracker && gitCfg.issues !== false)
    out.push(
      `Issues go to ${tracker}. When the user mentions a bug, an idea or a task that will not be done in this session, offer in one line to open an issue (issue skill); never for what is being fixed right now. ` +
        'When a commit implements an open issue, offer to close it.',
    );
  if (gitCfg.releases !== false && info.untagged) out.push(`CHANGELOG.md has ${info.untagged} dated but it was never tagged: mention it once.`);
  if (gitCfg.releases !== false && info.bump) {
    const tagOf = (v) => (gitCfg.tag || 'v{version}').replace('{version}', v);
    out.push(
      `${info.commits.length} commit(s) since ${info.tag || 'the start'}, next release would be ${tagOf(info.version)} (${info.bump}). ` +
        'When a piece of work is finished and committed, offer the release once (release skill); never tag or push without the user saying yes.',
    );
  }
  return out.length ? `preflight-env, this repository: ${out.join(' ')}` : '';
}

// --- plan and apply ---

export function plan(results, ids = []) {
  const seen = new Set();
  return results
    .filter((r) => !r.ok && (!ids.length || ids.includes(r.area)))
    .flatMap((r) => r.actions.map((a) => ({ ...a, area: r.area })))
    .filter((a) => {
      // confluence and jira share one plugin: install it once.
      const key = a.run || a.manual || a.desc;
      return seen.has(key) ? false : seen.add(key);
    });
}

function apply(actions, dry) {
  const backupDir = path.join(CLAUDE, 'backups', `preflight-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  const tag = dry ? '[dry-run] ' : '';
  const backup = (p) => {
    if (!fs.existsSync(p)) return;
    const to = path.join(backupDir, path.basename(p));
    console.log(`${tag}backup ${p} -> ${to}`);
    if (!dry) {
      fs.mkdirSync(backupDir, { recursive: true });
      fs.copyFileSync(p, to);
    }
  };
  let failed = 0;
  for (const a of actions.filter((a) => a.run)) {
    console.log(`${tag}run [${a.area}] ${a.run}`);
    if (!dry && spawnSync(a.run, { shell: true, stdio: 'inherit' }).status !== 0) {
      console.log(`  failed: ${a.run}`);
      failed++;
    }
  }
  const settingsActions = actions.filter((a) => a.settings);
  if (settingsActions.length) {
    const s = readJSON(SETTINGS, {});
    for (const a of settingsActions) {
      console.log(`${tag}settings.json [${a.area}] ${a.desc}`);
      a.settings(s);
    }
    backup(SETTINGS);
    if (!dry) fs.writeFileSync(SETTINGS, JSON.stringify(s, null, 2) + '\n');
  }
  for (const a of actions.filter((a) => a.file)) {
    console.log(`${tag}write [${a.area}] ${a.desc}`);
    backup(a.file);
    if (!dry) {
      fs.mkdirSync(path.dirname(a.file), { recursive: true });
      fs.writeFileSync(a.file, a.content);
    }
  }
  const manual = actions.filter((a) => a.manual);
  if (manual.length) console.log(`\nleft to you:\n${manual.map((a) => `- [${a.area}] ${a.manual}`).join('\n')}`);
  return failed ? 1 : 0;
}

// --- scan: what the init questionnaire shows ---

export function scan(catalog, profile) {
  const results = new Map(
    checks({ tools: Object.fromEntries(Object.keys(catalog.tools).map((id) => [id, profile?.tools?.[id] || {}])) }, catalog, { deep: true }).map((r) => [r.area, r]),
  );
  return {
    os: OS,
    profile: PROFILE,
    current: profile,
    questions: catalog.questions.map((q) => ({
      ...q,
      options: q.options.map((id) => {
        const t = catalog.tools[id];
        const r = results.get(id);
        return { id, label: t.label, why: t.why, fallback: t.fallback, ready: r.ok, status: r.msg };
      }),
    })),
  };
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

export const templatesDir = () => (fs.existsSync(path.join(PROFILE, 'templates')) ? path.join(PROFILE, 'templates') : path.join(ROOT, 'templates'));

export function audit(dir, profile, tdir = templatesDir()) {
  const issues = [];
  const tfiles = walk(tdir).map((f) => path.relative(tdir, f).split(path.sep).join('/'));
  const read = (p) => fs.readFileSync(p, 'utf8');
  for (const rel of [...tfiles, ...(profile?.audit?.extra || [])]) {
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
  // French (or any) twins should keep the same shape as the original.
  for (const twin of tfiles.filter((f) => /\.[a-z]{2}\.md$/.test(f))) {
    const orig = twin.replace(/\.[a-z]{2}\.md$/, '.md');
    if (!fs.existsSync(path.join(dir, twin)) || !fs.existsSync(path.join(dir, orig))) continue;
    const [a, b] = [orig, twin].map((f) => headings(read(path.join(dir, f))).length);
    if (a !== b) issues.push(`${twin}: ${b} sections vs ${a} in ${orig}, twins out of sync?`);
  }
  const changelog = path.join(dir, 'CHANGELOG.md');
  if (fs.existsSync(changelog)) {
    const bad = headings(read(changelog)).filter((h) => !/^(\d+\.\d+\.\d+ \((\d{4}-\d{2}-\d{2}|unreleased)\)|unreleased)$/i.test(h));
    if (bad.length) issues.push(`CHANGELOG.md: headings not "X.Y.Z (YYYY-MM-DD)" or "Unreleased": ${bad.join(', ')}`);
  }
  const license = path.join(dir, 'LICENSE');
  if (fs.existsSync(license) && profile?.author && !read(license).includes(profile.author)) issues.push(`LICENSE: copyright holder is not "${profile.author}"`);
  return issues;
}

function auditCmd(profile, target, all) {
  const dir = path.resolve(expandHome(target) || '.');
  const projects = all
    ? fs
        .readdirSync(dir)
        .map((d) => path.join(dir, d))
        .filter((d) => fs.existsSync(path.join(d, '.git')))
    : [dir];
  let bad = 0;
  console.log(`templates: ${templatesDir()}`);
  for (const p of projects) {
    const issues = audit(p, profile);
    bad += issues.length ? 1 : 0;
    console.log(`${issues.length ? 'FAIL' : 'ok  '} ${p}${issues.map((i) => `\n       - ${i}`).join('')}`);
  }
  return bad ? 1 : 0;
}

const USAGE = `preflight <command>
  scan                      JSON for the init questionnaire: every catalog tool and whether it is ready
  doctor                    check the profile's tools, run smoke tests and the connector lookup
  plan [tool...]            what apply would do
  apply [--dry-run] [tool...]  install, enable, configure what doctor found missing (backs up first)
  audit [dir] [--all]       check a project (or every git repo under dir) against the templates
  release [dir]             last tag, commits since, next version and a changelog draft
  labels [dir] [--fix]      labels missing from the GitHub/GitLab repo (create them with --fix)
  git-config                the merged git settings: commit types, tag format, labels, issue templates
  session-start             SessionStart hook output (JSON)

profile: ${PROFILE}`;

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'session-start') return sessionStart();
  const flags = new Set(rest.filter((a) => a.startsWith('--')));
  const args = rest.filter((a) => !a.startsWith('--'));
  const profile = loadProfile();
  const catalog = loadCatalog(profile);
  if (cmd === 'scan') return void console.log(JSON.stringify(scan(catalog, profile), null, 2));
  if (cmd === 'audit') return auditCmd(profile, args[0], flags.has('--all'));
  if (cmd === 'release') return releaseCmd(catalog, path.resolve(expandHome(args[0]) || '.'));
  if (cmd === 'labels') return labelsCmd(catalog, path.resolve(expandHome(args[0]) || '.'), flags.has('--fix'));
  if (cmd === 'git-config') return void console.log(JSON.stringify(catalog.git, null, 2));
  if (!['doctor', 'plan', 'apply'].includes(cmd)) {
    console.log(USAGE);
    return cmd ? 2 : 0;
  }
  if (!profile) {
    console.log(`no profile at ${PROFILE}: run /preflight in Claude Code to create one`);
    return 1;
  }
  const results = checks(profile, catalog, { deep: true });
  if (cmd === 'doctor') {
    for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.msg}`);
    return results.every((r) => r.ok) ? 0 : 1;
  }
  const actions = plan(results, args);
  if (!actions.length) return void console.log('nothing to do');
  return apply(actions, cmd === 'plan' || flags.has('--dry-run'));
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main() ?? 0;
