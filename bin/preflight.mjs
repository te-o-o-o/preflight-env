#!/usr/bin/env node
// preflight-env: sets up and checks a Claude Code environment.
//
// Configuration comes in layers, all with the same shape (preflight.json, catalog.json, conventions.md,
// commits.md, issues/, templates/), resolved in this order, the last one winning:
//   tool      <plugin>/defaults/                     strict defaults
//   profile   ~/.config/preflight-env/               the user, everywhere
//   team      <repo>/.preflight/                     committed in a repo, shared by a team
//   local     ~/.config/preflight-env/projects/<n>/  the user, on the folders listed in its "match"
// JSON merges as RFC 7386 (objects merge, values replace, null removes); files replace by path.
//
// Node stdlib only: plugins such as ponytail already need node, and a session hook must start fast with no build step.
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
const configHome = () => process.env.XDG_CONFIG_HOME || (OS === 'win32' ? process.env.APPDATA || HOME : path.join(HOME, '.config'));
// The profile lives outside the plugin: the plugin cache is replaced on every update, the profile is the user's (and can be a git repo).
export const PROFILE = process.env.PREFLIGHT_PROFILE || path.join(configHome(), 'preflight-env');
const FILE_ROOTS = ['conventions.md', 'commits.md', 'issues', 'templates'];
// SessionStart additionalContext is capped at 10,000 characters: past this budget, conventions are pointed to, not inlined.
const CONTEXT_BUDGET = 9500;
// PREFLIGHT_DRY_RUN=1: try the whole flow (questionnaire included) without installing, writing settings or creating labels.
const DRY = !!process.env.PREFLIGHT_DRY_RUN;

export const readJSON = (p, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
};
const expandHome = (p) => (p?.startsWith('~') ? path.join(HOME, p.slice(1)) : p);
const tilde = (p) => (p.startsWith(HOME) ? '~' + p.slice(HOME.length).split(path.sep).join('/') : p);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInside = (p, dir) => {
  const rel = path.relative(dir, p);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};
const walk = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])) : []);

export function onPath(cmd) {
  const exts = OS === 'win32' ? (process.env.PATHEXT || '.EXE;.CMD').split(';') : [''];
  return (process.env.PATH || '').split(path.delimiter).some((d) => d && exts.some((e) => fs.existsSync(path.join(d, cmd + e))));
}

const hookCommands = (hooks) =>
  Object.values(hooks || {})
    .flat()
    .flatMap((g) => g.hooks || [])
    .map((h) => h.command || '');

const git = (dir, args) => {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 5000 });
  return r.status === 0 ? r.stdout.trim() : null;
};

// --- layers: merge, validate, resolve ---

// RFC 7386 JSON Merge Patch, recording which layer set each leaf.
export function mergePatch(target, patch, origin = '', origins = null, prefix = '') {
  if (!isObj(patch)) return patch;
  const out = isObj(target) ? { ...target } : {};
  for (const [k, v] of Object.entries(patch)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v === null) {
      delete out[k];
      if (origins) origins[key] = `${origin}, removed`;
    } else if (isObj(v)) {
      out[k] = mergePatch(out[k], v, origin, origins, key);
      if (origins && !Object.keys(v).length) origins[key] = origin; // an empty object is a value too: tools.github = {} picks GitHub
    }
    else {
      out[k] = v;
      if (origins) origins[key] = origin;
    }
  }
  return out;
}

const distance = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};
const hint = (key, known) => {
  const best = known.map((k) => [k, distance(key, k)]).sort((a, b) => a[1] - b[1])[0];
  return best && best[1] <= 2 ? `, did you mean "${best[0]}"?` : '';
};

// The JSON Schema subset schema.json uses, with its standard meaning: an object is open unless its schema says
// additionalProperties: false, which schema.json does everywhere a key can be mistyped.
// null is always valid in a layer: it means "remove what a lower layer set".
export function validate(value, schema, root = schema, at = '', errors = []) {
  if (value === null) return errors;
  if (schema.$ref) schema = root.$defs[schema.$ref.split('/').pop()];
  const types = [].concat(schema.type || []);
  const t = Array.isArray(value) ? 'array' : typeof value;
  if (types.length && !types.includes(t)) {
    errors.push(`${at || '(top)'}: expected ${types.join(' or ')}, got ${t}`);
    return errors;
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${at}: "${value}" is not one of ${schema.enum.join(', ')}`);
  if (t === 'object') {
    const props = schema.properties || {};
    const extra = schema.additionalProperties;
    for (const [k, v] of Object.entries(value)) {
      const key = at ? `${at}.${k}` : k;
      const sub = props[k] ?? (isObj(extra) ? extra : extra === false ? null : {});
      if (sub) validate(v, sub, root, key, errors);
      else errors.push(`${key}: unknown key${hint(k, Object.keys(props))}`);
    }
  }
  if (t === 'array' && schema.items) value.forEach((v, i) => validate(v, schema.items, root, `${at}[${i}]`, errors));
  return errors;
}

const SCHEMA = readJSON(path.join(ROOT, 'schema.json'), {});

export function loadLayer(name, dir) {
  const layer = { name, dir, json: {}, files: {}, removed: [], errors: [] };
  const read = (file) => {
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) return {};
    try {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) {
      layer.errors.push(`${tilde(p)}: ${e.message}`);
      return {};
    }
  };
  const json = read('preflight.json');
  const catalog = read('catalog.json');
  layer.errors.push(...validate(json, SCHEMA).map((e) => `${tilde(path.join(dir, 'preflight.json'))}: ${e}`));
  layer.errors.push(...validate({ catalog }, SCHEMA).map((e) => `${tilde(path.join(dir, 'catalog.json'))}: ${e}`));
  const { $schema, match, files, ...rest } = json;
  // A broken layer can hold anything here: keep only what is usable.
  layer.match = [].concat(match ?? []).filter((m) => typeof m === 'string');
  layer.removed = Object.keys(files || {});
  layer.json = rest;
  if (Object.keys(catalog).length) layer.json.catalog = mergePatch(catalog, rest.catalog || {});
  for (const r of FILE_ROOTS) {
    const p = path.join(dir, r);
    if (!fs.existsSync(p)) continue;
    for (const f of fs.statSync(p).isDirectory() ? walk(p) : [p]) layer.files[path.relative(dir, f).split(path.sep).join('/')] = f;
  }
  return layer;
}

export function layersFor(cwd) {
  const layers = [loadLayer('tool', path.join(ROOT, 'defaults'))];
  if (fs.existsSync(PROFILE)) layers.push(loadLayer('profile', PROFILE));
  const top = cwd && git(cwd, ['rev-parse', '--show-toplevel']);
  if (top && fs.existsSync(path.join(top, '.preflight'))) layers.push(loadLayer('team', path.join(top, '.preflight')));
  const projects = path.join(PROFILE, 'projects');
  if (fs.existsSync(projects))
    for (const n of fs.readdirSync(projects).sort()) {
      const l = loadLayer(`local:${n}`, path.join(projects, n));
      l.applies = !!cwd && l.match.some((m) => isInside(path.resolve(cwd), path.resolve(expandHome(m))));
      if (l.errors.length || l.applies) layers.push(l);
    }
  return layers;
}

export function resolve(cwd = process.cwd()) {
  let config = {};
  const origins = {};
  const files = {};
  const errors = [];
  const used = [];
  const broken = [];
  for (const l of layersFor(cwd)) {
    // A broken layer is skipped whole: half a layer is worse than none.
    if (l.errors.length) {
      // Still report its tool settings mistakes, or fixing one typo would only reveal the next.
      const tried = mergePatch(config, l.json);
      errors.push(...l.errors, ...toolErrors({ ...tried, tools: l.json.tools || {} }).map((e) => `${tilde(path.join(l.dir, 'preflight.json'))}: ${e}`));
      // No readable "match": it may be about any folder.
      if (l.name === 'team' || (l.name.startsWith('local:') && (l.applies || (cwd && !l.match.length)))) broken.push(l.name);
      continue;
    }
    used.push(l.name);
    config = mergePatch(config, l.json, l.name, origins);
    for (const rel of l.removed) for (const f of Object.keys(files)) if (f === rel || f.startsWith(rel + '/')) delete files[f];
    for (const [rel, abs] of Object.entries(l.files)) files[rel] = { path: abs, origin: l.name };
  }
  // A skipped folder layer may have turned these off: stay closed until it is fixed, never fall back to looser rules.
  if (broken.length) config = mergePatch(config, { git: { issues: false, releases: false } }, `${broken.join(', ')}, broken`, origins);
  return { config, origins, files, errors, layers: used, configured: fs.existsSync(path.join(PROFILE, 'preflight.json')) };
}

const fileText = (r, rel) => (r.files[rel] ? fs.readFileSync(r.files[rel].path, 'utf8') : '');

// Settings each picked tool accepts are declared by its catalog entry: anything else is a typo.
export function toolErrors(config) {
  const errors = [];
  for (const [id, params] of Object.entries(config.tools || {})) {
    const tool = config.catalog?.[id];
    if (!tool) {
      errors.push(`tools.${id}: not in the catalog${hint(id, Object.keys(config.catalog || {}))}`);
      continue;
    }
    for (const [k, v] of Object.entries(params || {})) {
      const spec = tool.params?.[k];
      if (!spec) errors.push(`tools.${id}.${k}: unknown setting${hint(k, Object.keys(tool.params || {}))}`);
      else if (spec.enum && !spec.enum.includes(v)) errors.push(`tools.${id}.${k}: "${v}" is not one of ${spec.enum.join(', ')}`);
      else if (spec.type && (spec.type === 'object' ? !isObj(v) : typeof v !== spec.type)) errors.push(`tools.${id}.${k}: expected ${spec.type}`);
    }
  }
  return errors;
}

// --- tools ---

const ponytailConfigPath = () => path.join(configHome(), 'ponytail', 'config.json'); // same lookup as ponytail's own hooks/ponytail-config.js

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
  const mcp = { ...(mcpFile.mcpServers || mcpFile), ...(isObj(manifest?.mcpServers) ? manifest.mcpServers : {}) };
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

// Folders an app knows about (Obsidian's vaults), most recent first: the setup uses them instead of asking for a path.
export function discoverFolders(tool) {
  const d = tool?.discover;
  if (!d) return [];
  const expand = (p) => expandHome(p.replace('%APPDATA%', process.env.APPDATA || ''));
  const keys = d.path.split('.');
  const found = [];
  const visit = (node, i, parent) => {
    if (i === keys.length) {
      if (typeof node === 'string' && fs.existsSync(node)) found.push({ path: node, rank: Number(parent?.[d.rank]) || 0 });
      return;
    }
    if (!isObj(node)) return;
    for (const k of keys[i] === '*' ? Object.keys(node) : [keys[i]]) visit(node[k], i + 1, node);
  };
  for (const f of d.files?.[OS] || []) visit(readJSON(expand(f), null), 0, null);
  return found.sort((a, b) => b.rank - a.rank).map((f) => f.path);
}

// An install hint is either a command (run by `apply`) or a URL (shown to the user).
const installAction = (hint, what) =>
  !hint ? { manual: `install ${what} (no known command for ${OS})` } : /^https?:/.test(hint) ? { manual: `install ${what}: ${hint}` } : { run: hint };

// State of one picked tool: { area, ok, msg, actions }. Actions: { run } (a command from the catalog), { manual } (the user does it:
// logins, tokens), { settings, desc } (a change to settings.json), { file, content, desc, mode? }, { remove, desc }.
export function toolState(id, tool, params, ctx) {
  if (!tool) return { area: id, ok: false, msg: `${id}: not in the catalog`, actions: [] };
  const res = (ok, msg, actions = []) => ({ area: id, ok, msg: `${tool.label || id}: ${msg}`, actions });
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
      problems.push('its hook is missing from settings.json');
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
        problems.push(`default level is ${level}, config wants ${params.level}`);
        if (process.env.PONYTAIL_DEFAULT_MODE) actions.push({ manual: `PONYTAIL_DEFAULT_MODE=${level} overrides the config file: change or remove it` });
        else actions.push({ file: p, content: JSON.stringify({ ...readJSON(p, {}), defaultMode: params.level }, null, 2) + '\n', desc: `ponytail default level -> ${params.level}` });
      }
    }
    if (!problems.length) return res(true, `ok${ctx.deep && tool.smoke ? ' (smoke test passed)' : ''}`);
    return res(false, problems.join('; '), actions.length ? actions : [{ manual: `reinstall: claude plugin install ${inst.id}` }]);
  }

  if (tool.kind === 'folder') {
    const dir = expandHome(params[tool.param]) || discoverFolders(tool)[0];
    if (!dir) return res(false, `no ${tool.param} folder set or found`, [{ manual: `run /preflight set to give the ${tool.param} folder` }]);
    if (!fs.existsSync(dir)) return res(false, `${dir} does not exist`, [{ manual: `fix tools.${id}.${tool.param} in your preflight.json` }]);
    const dirs = ctx.settings.permissions?.additionalDirectories || [];
    if (dirs.some((d) => path.resolve(expandHome(d)) === path.resolve(dir))) return res(true, `${tilde(dir)} readable by Claude`);
    return res(false, `${tilde(dir)} not readable by Claude yet`, [
      { settings: (s) => ((s.permissions ??= {}).additionalDirectories ??= []).push(dir), desc: `allow ${tilde(dir)} in permissions.additionalDirectories` },
    ]);
  }
  return res(false, `unknown kind "${tool.kind}"`);
}

const toolParams = (config, id) => mergePatch(config.catalog?.[id]?.defaults || {}, config.tools?.[id] || {});

// Tools install once for the whole machine (plugins and connectors have no folder scope), so doctor and
// apply also cover the ones a folder layer adds, wherever they run. The folder only decides what Claude uses.
export function machineTools(r) {
  const out = { tools: { ...r.config.tools }, catalog: { ...r.config.catalog } };
  const projects = path.join(PROFILE, 'projects');
  for (const n of fs.existsSync(projects) ? fs.readdirSync(projects).sort() : []) {
    const m = loadLayer(`local:${n}`, path.join(projects, n)).match?.[0];
    if (!m) continue;
    const { config } = resolve(expandHome(m));
    for (const [id, v] of Object.entries(config.tools || {})) if (!(id in out.tools)) [out.tools[id], out.catalog[id]] = [v, config.catalog?.[id]];
  }
  return out;
}

// --- git: commits, releases, labels ---

export function parseCommit(subject, body = '') {
  const m = /^(\w+)(?:\(([^)]+)\))?(!)?: (.+)$/.exec(subject);
  return m ? { type: m[1], scope: m[2] || null, breaking: !!m[3] || /^BREAKING[ -]CHANGE:/m.test(body), desc: m[4] } : null;
}

const RANK = { patch: 1, minor: 2, major: 3 };
export function newer(a, b) {
  if (!b) return true;
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  return x.map((n, i) => n - y[i]).find((n) => n !== 0) > 0;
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
  const [x, y, z] = current.split('.').map(Number);
  if (bump === 'major' && x === 0) bump = 'minor';
  const version = bump === 'major' ? `${x + 1}.0.0` : bump === 'minor' ? `${x}.${y + 1}.0` : `${x}.${y}.${z + 1}`;
  return { bump, version };
}

export function repoInfo(dir, gitCfg = {}) {
  if (!dir || git(dir, ['rev-parse', '--is-inside-work-tree']) !== 'true') return null;
  const top = git(dir, ['rev-parse', '--show-toplevel']);
  const remote = git(dir, ['remote', 'get-url', 'origin']) || '';
  const hostname = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?([^/:]+)/i.exec(remote)?.[1] || null;
  const host = !remote ? 'none' : hostname === 'github.com' ? 'github' : /gitlab/i.test(hostname) ? 'gitlab' : 'other';
  const prefix = (gitCfg.tag || 'v{version}').split('{version}')[0];
  const tag = git(dir, ['describe', '--tags', '--abbrev=0', '--match', `${prefix}[0-9]*`]);
  const log = git(dir, ['log', '--no-merges', '--format=%H%x1f%s%x1f%b%x1e', ...(tag ? [`${tag}..HEAD`] : [])]) || '';
  const commits = log
    .split('\x1e')
    .map((e) => e.trim())
    .filter(Boolean)
    .map((e) => {
      const [hash, subject, body = ''] = e.split('\x1f');
      return { hash, subject, ...(parseCommit(subject, body) || { type: null }) };
    })
    .filter((c) => !/^chore: release /.test(c.subject));
  const current = tag ? tag.slice(prefix.length) : null;
  // A CHANGELOG already dated past the last tag means a release was prepared but never tagged.
  const changelog = path.join(top, 'CHANGELOG.md');
  const documented = fs.existsSync(changelog) ? /^## (\d+\.\d+\.\d+) \(\d{4}-\d{2}-\d{2}\)/m.exec(fs.readFileSync(changelog, 'utf8'))?.[1] : null;
  const untagged = documented && newer(documented, current) ? documented : null;
  // The changelog pass: user-facing commits made after the last CHANGELOG.md edit are probably not in it yet.
  // Never enforced per commit: quick, messy fixes are part of real work; the pass happens before a release.
  const lastEdit = git(dir, ['log', '-1', '--format=%H', '--', 'CHANGELOG.md']);
  const after = new Set((git(dir, ['log', '--format=%H', ...(lastEdit ? [`${lastEdit}..HEAD`] : [])]) || '').split('\n').filter(Boolean));
  for (const c of commits) c.afterChangelog = after.has(c.hash);
  const userFacing = commits.filter((c) => c.breaking || !!gitCfg.commitTypes?.[c.type]?.changelog);
  // No CHANGELOG.md, or releases off for this folder: the project does not keep one, there is nothing to catch up.
  const pending = fs.existsSync(path.join(top, 'CHANGELOG.md')) && gitCfg.releases !== false ? userFacing.filter((c) => c.afterChangelog) : [];
  return { top, host, hostname, remote, tag, current, commits, untagged, lastEdit, userFacing, pending, ...nextVersion(current, commits, gitCfg.commitTypes || {}) };
}

const HOOK_MARK = 'preflight-env commit-msg check';
// Plain sh, no node: git runs it on every commit, in any terminal, and it must not depend on where the plugin is installed.
export function commitHookScript(config) {
  const types = Object.keys(config.git?.commitTypes || {}).join('|');
  const oneLine = config.commits?.oneLine !== false;
  return `#!/bin/sh
# ${HOOK_MARK}: generated from your preflight-env config, rewritten by \`preflight apply\` when it changes.
# Skip it once with: git commit --no-verify
msg=$(sed '/^# -* >8 -*$/,$d' "$1" | grep -v '^#')
first=$(printf '%s\\n' "$msg" | head -n 1)
case "$first" in "Merge "*|"Revert "*|fixup!*|squash!*|amend!*) exit 0 ;; esac
if ! printf '%s\\n' "$first" | grep -Eq '^(${types})(\\([a-z0-9._/-]+\\))?!?: [^ ]'; then
  echo "preflight-env: the commit message must be type(scope): subject" >&2
  echo "  types: ${types.replaceAll('|', ', ')}" >&2
  echo "  got:   $first" >&2
  exit 1
fi
${
  oneLine
    ? `if [ -n "$(printf '%s\\n' "$msg" | tail -n +2 | grep -v '^[[:space:]]*$')" ]; then
  echo "preflight-env: one line only: no body, no trailer (Co-Authored-By included)" >&2
  exit 1
fi
`
    : ''
}exit 0
`;
}

// The commit-msg hook of one repo: installed, up to date, or left alone when the repo manages its own hooks.
export function commitHookState(dir, config) {
  const want = config.commits?.check !== false;
  const common = git(dir, ['rev-parse', '--git-common-dir']);
  if (!common) return null;
  const file = path.join(path.resolve(dir, common), 'hooks', 'commit-msg');
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const ours = existing?.includes(HOOK_MARK);
  const res = (ok, msg, actions = []) => ({ area: 'commit-check', ok, msg: `commit check: ${msg}`, actions });
  if (!want) return ours ? res(false, 'off in your config but still installed in this repo', [{ remove: file, desc: 'remove the commit-msg check from this repo' }]) : null;
  const hooksPath = git(dir, ['config', 'core.hooksPath']);
  if (hooksPath) return res(true, `this repo manages its hooks (core.hooksPath=${hooksPath}), left alone`);
  if (existing && !ours) return res(true, 'this repo has its own commit-msg hook, left alone');
  const content = commitHookScript(config);
  if (existing === content) return res(true, 'active in this repo');
  return res(false, existing ? 'out of date with your config' : 'not installed in this repo', [{ file, content, mode: 0o755, desc: `install the commit-msg check in ${tilde(path.dirname(path.dirname(file)))}` }]);
}

// What the session should know about the repo it starts in: where issues go, whether a release is due.
export function gitContext(info, gitCfg) {
  if (!info) return '';
  const tracker = { github: 'GitHub (gh)', gitlab: `GitLab (glab, ${info.hostname})` }[info.host];
  const out = [];
  if (tracker && gitCfg.issues !== false)
    out.push(
      `Issues go to ${tracker}. When the user mentions a bug, an idea or a task that will not be done in this session, offer in one line to open an issue (issue skill); never for what is being fixed right now. ` +
        'When a commit implements an open issue, offer to close it.',
    );
  if (gitCfg.issues === false) out.push('Never offer to open issues in this repository.');
  if (gitCfg.releases !== false && info.untagged) out.push(`CHANGELOG.md has ${info.untagged} dated but it was never tagged: mention it once.`);
  if (gitCfg.releases !== false && info.bump)
    out.push(
      `${info.commits.length} commit(s) since ${info.tag || 'the start'}, next release would be ${(gitCfg.tag || 'v{version}').replace('{version}', info.version)} (${info.bump}). ` +
        'When a piece of work is finished and committed, offer the release once (release skill); never tag or push without the user saying yes.',
    );
  if (gitCfg.releases === false) out.push('Never offer releases in this repository.');
  if (info.pending?.length)
    out.push(
      `${info.pending.length} user-facing commit(s) came after the last CHANGELOG.md edit. Do the changelog pass (changelog skill) before a release or when the user asks; never block or slow down work for it.`,
    );
  return out.length ? `preflight-env, this repository: ${out.join(' ')}` : '';
}

// --- checks ---

export function checks(r, { deep = false, cwd = null } = {}) {
  const { config } = r;
  const settings = readJSON(SETTINGS, {});
  const mcp = deep ? spawnSync('claude', ['mcp', 'list'], { encoding: 'utf8', timeout: 60000, shell: OS === 'win32' }).stdout || '' : null;
  const ctx = { settings, mcp, deep };
  const out = [...r.errors, ...toolErrors(config)].map((e) => ({ area: 'config', ok: false, msg: `config: ${e}`, actions: [] }));
  const all = deep ? machineTools(r) : config;
  for (const id of Object.keys(all.tools || {})) if (all.catalog?.[id]) out.push(toolState(id, all.catalog[id], toolParams(all, id), ctx));

  // No Claude trailer on commits or PRs unless a layer asks for one: commits belong to their author.
  if (config.commits?.attribution !== true) {
    const off = settings.attribution?.commit === '' && settings.attribution?.pr === '';
    out.push({
      area: 'attribution',
      ok: off,
      msg: off ? 'attribution: no Co-Authored-By on commits and PRs' : 'attribution: Claude Code still adds Co-Authored-By / PR attribution',
      actions: off ? [] : [{ settings: (s) => (s.attribution = { ...s.attribution, commit: '', pr: '' }), desc: 'turn off commit and PR attribution' }],
    });
  }
  const repo = cwd && repoInfo(cwd, config.git);
  if (repo) {
    const hook = commitHookState(repo.top, config);
    if (hook) out.push(hook);
    // Information, not a failure: the changelog catches up in a pass, it is never a blocker.
    if (deep && repo.pending.length)
      out.push({ area: 'changelog', ok: true, info: true, msg: `changelog: ${repo.pending.length} user-facing commit(s) since the last CHANGELOG.md edit, run the pass with /changelog`, actions: [] });
    if (deep && ['github', 'gitlab'].includes(repo.host)) {
      const bin = repo.host === 'github' ? 'gh' : 'glab';
      if (onPath(bin)) {
        const ok = spawnSync(bin, ['auth', 'status', '--hostname', repo.hostname], { encoding: 'utf8', timeout: 15000, shell: OS === 'win32' }).status === 0;
        out.push({ area: bin, ok, msg: `${bin}: ${ok ? `logged in to ${repo.hostname}` : `not logged in to ${repo.hostname}`}`, actions: ok ? [] : [{ manual: `log in: ! ${bin} auth login --hostname ${repo.hostname}` }] });
      }
    }
  }
  return out;
}

// Folder layers that do not apply here, with what differs: Claude started above a work folder still knows its rules.
export function otherFolders(r) {
  const projects = path.join(PROFILE, 'projects');
  const out = [];
  for (const n of fs.existsSync(projects) ? fs.readdirSync(projects).sort() : []) {
    if (r.layers.includes(`local:${n}`)) continue;
    const { match } = loadLayer(`local:${n}`, path.join(projects, n));
    if (!match.length) continue;
    const { config } = resolve(expandHome(match[0]));
    const off = [
      ['issues', config.git?.issues],
      ['releases', config.git?.releases],
      ['commit check', config.commits?.check],
      ['proposing commits', config.commits?.propose],
    ].filter(([, v]) => v === false).map(([k]) => `${k} off`);
    const only = Object.keys(config.tools || {}).filter((id) => !(id in (r.config.tools || {})));
    const not = Object.keys(r.config.tools || {}).filter((id) => !(id in (config.tools || {})));
    const parts = [...off, only.length && `tools there: ${only.join(', ')}`, not.length && `not used there: ${not.join(', ')}`].filter(Boolean);
    if (parts.length) out.push(`${match.join(', ')}: ${parts.join('; ')}`);
  }
  return out;
}

// The folder a shell command acts in: the last `cd <dir>` or `git -C <dir>` in it, else the session's folder.
// ponytail: a regex, not a shell parser; a path built from variables falls back to cwd.
export function commandDir(command, cwd) {
  let dir = cwd;
  for (const m of command.matchAll(/(?:^|&&|;|\|\|)\s*cd\s+("[^"]+"|'[^']+'|[^\s;&|]+)|\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)/g)) {
    const p = (m[1] || m[2]).replace(/^["']|["']$/g, '');
    if (!p.includes('$')) dir = path.resolve(dir, expandHome(p));
  }
  return dir;
}

// What a command would do that a layer can turn off, and the git key that turns it off.
const GUARDED = [
  [/\b(gh|glab)\s+issue\s+create\b/, 'issues'],
  [/\b(gh|glab)\s+release\s+create\b|\bgit(\s+-C\s+\S+)?\s+tag\s+(?:-[asmf]\b|--annotate\b|--sign\b|[^-\s;&|])/, 'releases'],
];

// `gh api` / `glab api` creating an issue or a release: the endpoint ends at the collection and the call is a POST (both CLIs
// switch to POST as soon as a field is given). Quoted strings are skipped whole, so a ";" in a title does not end the call.
function apiCreates(command) {
  for (const [, args] of command.replace(/\\\r?\n/g, ' ').matchAll(/\b(?:gh|glab)\s+api\s+((?:"[^"]*"|'[^']*'|[^;&|\n"'])*)/g)) {
    const key = args.match(/(?:repos|projects)\/[^\s"'?]+\/(issues|releases)\/?(?=[\s"'?]|$)/)?.[1];
    const method = args.match(/(?:^|\s)(?:-X|--method)[\s=]*["']?([a-z]+)/i)?.[1];
    if (key && (method ? /^post$/i.test(method) : /(?:^|\s)(?:-[fF]|--field|--raw-field|--form|--input)/.test(args))) return key;
  }
  return null;
}

// GitHub and GitLab MCP servers only: `git.issues` is about the repo's issues, Jira and Linear stay usable.
// GitHub's issue_write also updates, so its method decides.
export function mcpCreates(tool, input = {}) {
  const name = /^mcp__.*(?:github|gitlab).*__(?:gitlab_)?(create_issue|issue_write|create_release|create_tag)$/i.exec(tool)?.[1];
  if (!name || (name === 'issue_write' && input.method === 'update')) return null;
  return name.includes('issue') ? 'issues' : 'releases';
}

// PreToolUse check: the session context is computed once, at start; this reads the rules of the folder the command acts in.
export function guard(command, cwd) {
  const key = GUARDED.find(([re]) => re.test(command))?.[1] || apiCreates(command);
  return key ? refusal(key, commandDir(command, cwd)) : null;
}

function refusal(key, dir) {
  const r = resolve(dir);
  if (r.config.git?.[key] !== false) return null;
  return `preflight-env: ${key} are off in ${tilde(dir)} (git.${key}: false, from ${r.origins[`git.${key}`] || 'a layer'}), so Claude does not ${key === 'issues' ? 'open an issue' : 'make a release or a tag'} there. Tell the user; they can change it with /preflight set.`;
}

function preTool() {
  // Never break a tool call: any failure lets it through.
  try {
    const input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
    const cwd = input.cwd || process.cwd();
    const tool = input.tool_name || '';
    // An MCP call names a remote repo, not a folder: the session's folder is all there is to go by.
    const key = mcpCreates(tool, input.tool_input);
    const reason = tool.startsWith('mcp__') ? key && refusal(key, cwd) : guard(input.tool_input?.command || '', cwd);
    if (reason) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }));
  } catch {}
}

export function sessionContext(r, results, repo = null) {
  const { config } = r;
  const ctx = [];
  if (config.language) ctx.push(`preflight-env: talk to the user in their language (${config.language}).`);
  if (config.level === 'beginner') ctx.push('preflight-env: the user is new to coding with Claude: explain new terms in one short sentence, propose before doing anything risky.');
  if (config.tools?.caveman) {
    const prose = Object.values(toolParams(config, 'caveman').full_prose_for || {});
    ctx.push(
      'preflight-env: caveman mode is ON by default. Use the caveman:caveman skill style for replies. ' +
        `Switch to full, normal prose for: ${prose.join('; ')}. Code, commit messages and documentation are always written normally.`,
    );
  }
  if (r.files['commits.md']) ctx.push(`preflight-env, commit rule (${r.files['commits.md'].origin}):\n${fileText(r, 'commits.md').trim()}`);
  if (config.commits?.propose !== false)
    ctx.push(
      'preflight-env: before any commit, show the commits you propose in one AskUserQuestion: the preview lists each commit (message, then its files); options "Commit (Recommended)", "Edit", "Not now". Commit only after the yes; several commits are proposed together, never one at a time.',
    );
  if (repo) ctx.push(gitContext(repo, config.git || {}));
  const others = otherFolders(r);
  if (others.length)
    ctx.push(
      `preflight-env: these folders have other rules than the ones above; when you work in one of them, follow its rules (\`preflight config\` run there shows them all):\n${others.map((o) => `- ${o}`).join('\n')}`,
    );
  const bad = results.filter((c) => !c.ok);
  if (bad.length)
    ctx.push(
      `preflight-env found ${bad.length} environment problem(s):\n${bad.map((c) => `- ${c.msg}`).join('\n')}\n` +
        'Mention them to the user in one line at the start of your first reply and offer to fix them with /preflight.',
    );
  const conv = r.files['conventions.md'];
  if (conv) {
    const inline = `preflight-env, the user's conventions (${conv.origin}):\n${fileText(r, 'conventions.md').trim()}`;
    const fits = [...ctx, inline].filter(Boolean).join('\n\n').length <= CONTEXT_BUDGET;
    ctx.push(fits ? inline : `preflight-env: the user's conventions are in ${tilde(conv.path)} (${conv.origin}), too long to inline here: read that file before writing code or docs.`);
  }
  return ctx.filter(Boolean).join('\n\n');
}

// What the user sees at session start: the layers in force here, the tools, and the git rules of this folder.
export function sessionSummary(r, repo, bad = 0) {
  const { config } = r;
  // Tools a folder layer adds come first: in that folder they are the news, and they must not hide in "+N".
  const local = (id) => (r.origins?.[`tools.${id}`] || '').startsWith('local:');
  const tools = Object.keys(config.tools || {}).sort((a, b) => local(b) - local(a)).map((id) => {
    const p = toolParams(config, id);
    return id === 'ponytail' && p.level ? `ponytail ${p.level}` : id;
  });
  const shown = tools.length > 6 ? `${tools.slice(0, 6).join(', ')} +${tools.length - 6}` : tools.join(', ') || 'no tools';
  const lines = [`preflight-env (${r.layers.join(' → ')}): ${shown}`];
  if (repo) {
    const on = (v) => (v === false ? 'off' : 'on');
    const git = [`issues ${on(config.git?.issues)}`, `releases ${on(config.git?.releases)}`, `commit check ${on(config.commits?.check)}`];
    if (config.git?.releases !== false && repo.bump) git.push(`${(config.git?.tag || 'v{version}').replace('{version}', repo.version)} due`);
    if (repo.pending?.length) git.push(`${repo.pending.length} not in the changelog`);
    lines.push(`${path.basename(repo.top)}: ${git.join(' · ')}`);
  }
  if (bad) lines.push(`⚠ ${bad} problem(s), run /preflight doctor`);
  return lines.join('\n');
}

function sessionStart() {
  // A hook must never break a session: report and exit 0 on any failure.
  try {
    const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
    const r = resolve(cwd);
    if (!r.configured) {
      const dry = DRY ? ' PREFLIGHT_DRY_RUN is set: this is a trial, apply and labels will only preview.' : '';
      const additionalContext = `preflight-env is installed but this machine has no profile yet (${tilde(PROFILE)}). In your first reply, offer to run /preflight to set up the environment.${dry}`;
      const systemMessage = `preflight-env: not set up yet, run /preflight${DRY ? ' (dry run: nothing will be installed or written)' : ''}`;
      return void process.stdout.write(JSON.stringify({ systemMessage, hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext } }));
    }
    const results = checks(r, { cwd });
    // git is local and fast (~20 ms): the one subprocess the hook allows itself.
    const repo = repoInfo(cwd, r.config.git);
    const bad = results.filter((c) => !c.ok).length;
    const out = { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: sessionContext(r, results, repo) } };
    const problems = bad ? `⚠ ${bad} problem(s), run /preflight doctor` : '';
    out.systemMessage =
      r.config.summary === false ? (problems ? `preflight-env: ${problems}` : undefined) : sessionSummary(r, repo, bad);
    if (DRY) out.systemMessage = `${out.systemMessage || 'preflight-env'} · dry run: nothing will be installed or written`;
    process.stdout.write(JSON.stringify(out));
  } catch (e) {
    process.stdout.write(JSON.stringify({ systemMessage: `preflight-env: session check crashed: ${e.message}` }));
  }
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
    const to = path.join(backupDir, path.basename(path.dirname(p)) + '-' + path.basename(p));
    console.log(`${tag}backup ${tilde(p)} -> ${tilde(to)}`);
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
  for (const a of actions.filter((a) => a.file || a.remove)) {
    console.log(`${tag}[${a.area}] ${a.desc}`);
    backup(a.file || a.remove);
    if (dry) continue;
    if (a.remove) fs.rmSync(a.remove);
    else {
      fs.mkdirSync(path.dirname(a.file), { recursive: true });
      fs.writeFileSync(a.file, a.content, a.mode ? { mode: a.mode } : undefined);
      if (a.mode) fs.chmodSync(a.file, a.mode);
    }
  }
  const manual = actions.filter((a) => a.manual);
  if (manual.length) console.log(`\nleft to you:\n${manual.map((a) => `- [${a.area}] ${a.manual}`).join('\n')}`);
  return failed ? 1 : 0;
}

// --- scan: what the setup questionnaire shows ---

// Where the user's code lives, from the origin of this repo and of the repos next to it: the setup detects it instead of asking.
export function detectHosts(top) {
  const hosts = {};
  const dirs = [top, ...fs.readdirSync(path.dirname(top)).map((d) => path.join(path.dirname(top), d)).filter((d) => d !== top && fs.existsSync(path.join(d, '.git')))];
  for (const d of dirs) {
    const info = repoInfo(d, {});
    if (!info || !['github', 'gitlab'].includes(info.host)) continue;
    const h = (hosts[info.host] ??= { hostnames: {}, repos: 0, current: false });
    h.repos++;
    h.hostnames[info.hostname] = true;
    if (d === top) h.current = true;
  }
  return hosts;
}

// Folders next to the project that group several repos (a work or client folder): the setup offers them as "folders
// with other rules" instead of asking for a path. Each comes with the hosts of its repos, a hint of who it belongs to.
export function detectContexts(top) {
  const parent = path.dirname(top);
  const out = [];
  for (const name of fs.readdirSync(parent)) {
    const dir = path.join(parent, name);
    if (dir === top || fs.existsSync(path.join(dir, '.git')) || !fs.statSync(dir).isDirectory()) continue;
    let repos = 0;
    const hosts = {};
    for (const sub of fs.readdirSync(dir)) {
      const r = fs.existsSync(path.join(dir, sub, '.git')) && repoInfo(path.join(dir, sub), {});
      if (!r) continue;
      repos++;
      if (r.hostname) hosts[r.hostname] = (hosts[r.hostname] || 0) + 1;
    }
    if (repos >= 2) out.push({ path: tilde(dir), repos, hosts });
  }
  return out;
}

// Languages a project uses, from the files git tracks: in an existing project the setup detects them instead of asking.
export function detectLanguages(dir, catalog) {
  const files = (dir && git(dir, ['ls-files'])) || '';
  const counts = {};
  for (const f of files.split('\n')) {
    const ext = path.extname(f).toLowerCase();
    if (!ext) continue;
    for (const [id, t] of Object.entries(catalog || {})) if (t.extensions?.[ext]) counts[id] = (counts[id] || 0) + 1;
  }
  // A stray file (one worker.js in a Go project) is mentioned, not picked: main = the top language or 3 files and more.
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([id, files], i) => ({ id, label: catalog[id].label, files, main: i === 0 || files >= 3 }));
}

export function scan(r, cwd = process.cwd()) {
  const { config } = r;
  const settings = readJSON(SETTINGS, {});
  const mcp = spawnSync('claude', ['mcp', 'list'], { encoding: 'utf8', timeout: 60000, shell: OS === 'win32' }).stdout || '';
  const ctx = { settings, mcp, deep: true };
  const questions = Object.entries(config.questions || {})
    .sort(([, a], [, b]) => (a.order ?? 99) - (b.order ?? 99))
    .map(([qid, q]) => ({
      id: qid,
      title: q.title,
      options: Object.entries(config.catalog || {})
        .filter(([, t]) => t.questions?.[qid])
        .map(([id, t]) => {
          const s = toolState(id, t, toolParams(config, id), ctx);
          return { id, label: t.label, why: t.why, fallback: t.fallback, picked: id in (config.tools || {}), ready: s.ok, status: s.msg, ...(t.discover ? { found: discoverFolders(t).map(tilde) } : {}) };
        }),
    }));
  const top = git(cwd, ['rev-parse', '--show-toplevel']);
  const project = top ? { name: path.basename(top), languages: detectLanguages(top, config.catalog), hosts: detectHosts(top), contexts: detectContexts(top) } : null;
  // How used to Claude Code the user is, so the setup does not have to ask.
  const projects = path.join(CLAUDE, 'projects');
  const experience = {
    plugins: Object.keys(readJSON(path.join(CLAUDE, 'plugins', 'installed_plugins.json'), {}).plugins || {}).length,
    projects: fs.existsSync(projects) ? fs.readdirSync(projects).length : 0,
  };
  // The system language, for when the user only typed /preflight. macOS keeps it outside LANG (often en_US).
  const apple = OS === 'darwin' ? (spawnSync('defaults', ['read', '-g', 'AppleLanguages'], { encoding: 'utf8' }).stdout || '').match(/[a-z]{2}/)?.[0] : null;
  const language = apple || (process.env.LC_ALL || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale || 'en').slice(0, 2).toLowerCase();
  return { os: OS, language, profile: PROFILE, configured: r.configured, layers: r.layers, project, experience, current: { ...config, catalog: undefined, questions: undefined }, questions };
}

// --- audit: does a project follow the templates? ---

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

export function audit(dir, r) {
  const issues = [];
  const templates = Object.fromEntries(
    Object.entries(r.files)
      .filter(([rel]) => rel.startsWith('templates/'))
      .map(([rel, f]) => [rel.slice('templates/'.length), f.path]),
  );
  const read = (p) => fs.readFileSync(p, 'utf8');
  for (const rel of [...Object.keys(templates), ...Object.values(r.config.audit?.require || {})]) {
    const found = rel.split('|').find((a) => fs.existsSync(path.join(dir, a)));
    if (!found) {
      issues.push(`missing ${rel.replaceAll('|', ' or ')}`);
      continue;
    }
    if (found.endsWith('.md') && templates[found]) {
      const have = headings(read(path.join(dir, found)));
      const missing = headings(read(templates[found])).filter((h) => !have.includes(h));
      if (missing.length) issues.push(`${found}: missing sections: ${missing.join(', ')}`);
    }
  }
  // Twins (README.fr.md next to README.md) should keep the same shape as the original.
  for (const twin of Object.keys(templates).filter((f) => /\.[a-z]{2}\.md$/.test(f))) {
    const orig = twin.replace(/\.[a-z]{2}\.md$/, '.md');
    if (!fs.existsSync(path.join(dir, twin)) || !fs.existsSync(path.join(dir, orig))) continue;
    const [a, b] = [orig, twin].map((f) => headings(read(path.join(dir, f))).length);
    if (a !== b) issues.push(`${twin}: ${b} sections vs ${a} in ${orig}, twins out of sync?`);
  }
  const changelog = path.join(dir, 'CHANGELOG.md');
  if (templates['CHANGELOG.md'] && fs.existsSync(changelog)) {
    const bad = headings(read(changelog)).filter((h) => !/^(\d+\.\d+\.\d+ \((\d{4}-\d{2}-\d{2}|unreleased)\)|unreleased)$/i.test(h));
    if (bad.length) issues.push(`CHANGELOG.md: headings not "X.Y.Z (YYYY-MM-DD)" or "Unreleased": ${bad.join(', ')}`);
  }
  const license = path.join(dir, 'LICENSE');
  if (templates.LICENSE && fs.existsSync(license) && r.config.author && !read(license).includes(r.config.author)) issues.push(`LICENSE: copyright holder is not "${r.config.author}"`);
  return issues;
}

function auditCmd(target, all) {
  const dir = path.resolve(expandHome(target) || '.');
  const projects = all
    ? fs
        .readdirSync(dir)
        .map((d) => path.join(dir, d))
        .filter((d) => fs.existsSync(path.join(d, '.git')))
    : [dir];
  let bad = 0;
  for (const p of projects) {
    // Each project resolves its own layers: a team or local layer can change the templates.
    const issues = audit(p, resolve(p));
    bad += issues.length ? 1 : 0;
    console.log(`${issues.length ? 'FAIL' : 'ok  '} ${p}${issues.map((i) => `\n       - ${i}`).join('')}`);
  }
  return bad ? 1 : 0;
}

// --- release and labels ---

function releaseCmd(r, dir) {
  const g = r.config.git || {};
  const info = repoInfo(dir, g);
  if (!info) return void console.log(`${dir} is not a git repository`) ?? 1;
  const tagOf = (v) => (g.tag || 'v{version}').replace('{version}', v);
  console.log(`last tag: ${info.tag || 'none'} · ${info.commits.length} commit(s) since · host: ${info.host}${info.hostname ? ` (${info.hostname})` : ''}`);
  if (g.releases === false) console.log('note: releases are turned off for this repository in your config');
  if (info.untagged) console.log(`warning: CHANGELOG.md has ${info.untagged} dated, but there is no ${tagOf(info.untagged)} tag: tag the release commit first`);
  if (!info.bump) return void console.log('next: nothing to release (no feat, fix, perf or breaking change since the last tag)');
  const count = (t) => info.commits.filter((c) => c.type === t).length;
  const counts = Object.keys(g.commitTypes || {}).filter(count).map((t) => `${count(t)} ${t}`).join(', ');
  console.log(`next: ${tagOf(info.version)} (${info.bump}: ${counts}${info.commits.some((c) => c.breaking) ? ', breaking' : ''})`);
  const sections = {};
  for (const c of info.commits) {
    const section = c.breaking ? 'Changed' : g.commitTypes?.[c.type]?.changelog;
    if (section) (sections[section] ??= []).push(`- ${c.desc}${c.breaking ? ' (breaking)' : ''}`);
  }
  const order = ['Added', 'Changed', 'Fixed'];
  const rank = (k) => (order.includes(k) ? order.indexOf(k) : order.length);
  const draft = Object.entries(sections)
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([k, v]) => `### ${k}\n\n${v.join('\n')}`)
    .join('\n\n');
  console.log(`\nchangelog draft:\n${draft}`);
  const odd = info.commits.filter((c) => !c.type);
  if (odd.length) console.log(`\nnot conventional, left out:\n${odd.map((c) => `- ${c.subject}`).join('\n')}`);
  return 0;
}

// Tests are suggested, never required: a change "has a test" when it touched a test file or added test code.
// ponytail: fixed patterns for the common languages, make them configurable when a real project needs it.
const TEST_PATH = /(^|\/)(tests?|Tests|__tests__|spec)\/|_test\.(go|rs|py)$|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$/;
const TEST_CODE = /^\+.*(#\[test\]|#\[cfg\(test\)\]|func Test|@Test\b|#expect\(|\b(it|test|describe)\(\s*['"`])/m;
const CODE = /\.(go|rs|swift|[cm]?[jt]sx?|py|rb|php|java|kt|cs|c|cc|cpp|h|lua)$/;
export function testsTouched(dir, hash) {
  const files = (git(dir, ['show', '--format=', '--name-only', hash]) || '').split('\n').filter(Boolean);
  if (files.some((f) => TEST_PATH.test(f))) return 'yes';
  const code = files.filter((f) => CODE.test(f));
  if (!code.length) return 'no code';
  return TEST_CODE.test(git(dir, ['show', '--format=', '-U0', hash, '--', ...code]) || '') ? 'yes' : 'none';
}

function changelogCmd(r, dir) {
  const info = repoInfo(dir, r.config.git);
  if (!info) return void console.log(`${dir} is not a git repository`) ?? 1;
  const file = path.join(info.top, 'CHANGELOG.md');
  const since = info.tag || 'the first commit';
  if (!fs.existsSync(file)) console.log('CHANGELOG.md: missing');
  else {
    const text = fs.readFileSync(file, 'utf8');
    const unreleased = /^## Unreleased\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/im.exec(text)?.[1].trim();
    console.log(`CHANGELOG.md: last edited in ${info.lastEdit?.slice(0, 7) || '?'}${unreleased ? `\n## Unreleased:\n${unreleased}` : ', no "## Unreleased" section'}`);
  }
  if (!info.userFacing.length) return void console.log(`\nno user-facing commit since ${since}`) ?? 0;
  console.log(`\nuser-facing commits since ${since} (✗ = after the last CHANGELOG edit, probably missing):`);
  let untested = 0;
  for (const c of info.userFacing) {
    const t = testsTouched(info.top, c.hash);
    if (t === 'none' && c.type === 'fix') untested++;
    console.log(`  ${c.afterChangelog ? '✗' : '✓'} ${c.hash.slice(0, 7)} ${c.subject}   tests: ${t}`);
  }
  console.log(`\n${info.pending.length} probably missing from the changelog${untested ? `; ${untested} fix(es) changed code without a test (a suggestion, not a rule)` : ''}`);
  return 0;
}

function labelsCmd(r, dir, fix) {
  const info = repoInfo(dir, r.config.git);
  if (!info || !['github', 'gitlab'].includes(info.host)) return void console.log('labels: needs a GitHub or GitLab origin') ?? 1;
  const [bin, list] = info.host === 'github' ? ['gh', ['label', 'list', '--json', 'name', '--limit', '500']] : ['glab', ['label', 'list', '--output', 'json']];
  const out = spawnSync(bin, list, { cwd: dir, encoding: 'utf8', timeout: 30000, shell: OS === 'win32' });
  if (out.status !== 0) return void console.log(`labels: \`${bin} ${list.join(' ')}\` failed: ${(out.stderr || '').trim()}`) ?? 1;
  const have = new Set(JSON.parse(out.stdout || '[]').map((l) => l.name));
  const missing = Object.entries(r.config.git?.labels || {}).filter(([name]) => !have.has(name));
  if (!missing.length) return void console.log(`labels: all present (${have.size} on the repo)`) ?? 0;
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

// --- config: the resolved view, with where each value comes from ---

function configCmd(r, prefix, all) {
  console.log(`layers: ${r.layers.join(' → ')}`);
  for (const e of r.errors) console.log(`skipped, invalid: ${e}`);
  const rows = Object.entries(r.origins)
    .filter(([k]) => (prefix ? k.startsWith(prefix) : all || !/^(catalog|questions)\./.test(k)))
    .filter(([k, o]) => all || o !== 'tool' || prefix)
    .map(([k, o]) => {
      const v = k.split('.').reduce((acc, p) => acc?.[p], r.config);
      return `${k} = ${o.endsWith('removed') ? '(removed)' : JSON.stringify(v)}   [${o}]`;
    });
  console.log(rows.length ? rows.join('\n') : '(nothing overridden: every value is a tool default; --all shows them)');
  console.log('\nfiles:');
  for (const [rel, f] of Object.entries(r.files)) if (!prefix || rel.startsWith(prefix)) console.log(`${rel}   [${f.origin}] ${tilde(f.path)}`);
  return r.errors.length ? 1 : 0;
}

const USAGE = `preflight <command>
  scan                         JSON for the setup questionnaire: every catalog tool, picked or not, ready or not
  doctor                       check everything for the current folder: tools, connectors, smoke tests, commit check, login
  plan [area...]               what apply would do
  apply [--dry-run] [area...]  install, enable, configure what doctor found (backs up first)
  config [key] [--all]         the resolved config and the layer each value comes from
  validate                     check every layer against the schema
  audit [dir] [--all]          check a project (or every git repo under dir) against the templates
  release [dir]                last tag, commits since, next version and a changelog draft
  changelog [dir]              the changelog pass: user-facing commits since the last tag, which came after the last CHANGELOG edit, which fixes have no test
  labels [dir] [--fix]         labels missing from the GitHub/GitLab repo (create them with --fix)
  git-config                   the resolved git settings and the issue templates and commit rule files
  session-start                SessionStart hook output (JSON)
  pre-tool                     PreToolUse hook: refuses an issue, a release or a tag where a layer turned them off

PREFLIGHT_DRY_RUN=1 turns apply and labels --fix into a preview.

profile: ${PROFILE}`;

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'session-start') return sessionStart();
  if (cmd === 'pre-tool') return preTool();
  const flags = new Set(rest.filter((a) => a.startsWith('--')));
  const args = rest.filter((a) => !a.startsWith('--'));
  const cwd = process.cwd();
  const dirArg = path.resolve(expandHome(args[0]) || '.');
  switch (cmd) {
    case 'scan':
      return void console.log(JSON.stringify(scan(resolve(cwd), cwd), null, 2));
    case 'config':
      return configCmd(resolve(cwd), args[0], flags.has('--all'));
    case 'validate': {
      const r = resolve(cwd);
      const errors = [...r.errors, ...toolErrors(r.config)];
      console.log(errors.length ? errors.join('\n') : `valid: ${r.layers.join(' → ')}`);
      return errors.length ? 1 : 0;
    }
    case 'audit':
      return auditCmd(args[0], flags.has('--all'));
    case 'release':
      return releaseCmd(resolve(dirArg), dirArg);
    case 'changelog':
      return changelogCmd(resolve(dirArg), dirArg);
    case 'labels':
      return labelsCmd(resolve(dirArg), dirArg, flags.has('--fix') && !DRY);
    case 'git-config': {
      const r = resolve(cwd);
      const files = Object.fromEntries(Object.entries(r.files).filter(([k]) => k.startsWith('issues/') || k === 'commits.md').map(([k, f]) => [k, f.path]));
      return void console.log(JSON.stringify({ git: r.config.git, commits: r.config.commits, files }, null, 2));
    }
    case 'doctor':
    case 'plan':
    case 'apply': {
      const r = resolve(cwd);
      if (!r.configured) {
        console.log(`no profile at ${PROFILE}: run /preflight in Claude Code to create one`);
        return 1;
      }
      const results = checks(r, { deep: true, cwd });
      if (cmd === 'doctor') {
        console.log(`layers: ${r.layers.join(' → ')}`);
        for (const x of results) console.log(`${x.info ? 'info' : x.ok ? 'ok  ' : 'FAIL'} ${x.msg}`);
        return results.every((x) => x.ok) ? 0 : 1;
      }
      const actions = plan(results, args);
      if (!actions.length) return void console.log('nothing to do');
      if (DRY && cmd === 'apply') console.log('PREFLIGHT_DRY_RUN is set: showing what apply would do, nothing is changed');
      return apply(actions, cmd === 'plan' || flags.has('--dry-run') || DRY);
    }
    default:
      console.log(USAGE);
      return cmd ? 2 : 0;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main() ?? 0;
