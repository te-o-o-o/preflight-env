// Weekly catalog check (.github/workflows/catalog.yml): does every catalog entry still point at something real?
// A stale entry breaks the setup for the next new user, so CI finds it first.
// Run: node bin/catalog-check.mjs [report.md]   exit 1 when an entry is broken.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Every check the catalog implies, as { tool, what, kind, arg }. Pure, so it is tested without the network.
export function targets(catalog) {
  const out = [];
  const install = (tool, what, map = {}) => {
    for (const [os, cmd] of Object.entries(map)) {
      let m;
      if (/^https?:\/\//.test(cmd)) out.push({ tool, what: `${what} (${os})`, kind: 'url', arg: cmd });
      else if ((m = /^brew install (\S+)$/.exec(cmd))) out.push({ tool, what: `${what} (${os})`, kind: 'brew', arg: m[1] });
      else if ((m = /^winget install --id (\S+)/.exec(cmd) || /^winget install (\S+)/.exec(cmd))) out.push({ tool, what: `${what} (${os})`, kind: 'winget', arg: m[1] });
      else if ((m = /^(?:sudo )?apt(?:-get)? install (\S+)/.exec(cmd))) out.push({ tool, what: `${what} (${os})`, kind: 'apt', arg: m[1] });
    }
  };
  for (const [tool, t] of Object.entries(catalog)) {
    if (t.kind === 'plugin' && t.id && t.marketplace) out.push({ tool, what: `plugin ${t.id}`, kind: 'plugin', arg: { id: t.id, repo: t.marketplace } });
    if (t.connector) out.push({ tool, what: `connector ${t.connector}`, kind: 'host', arg: t.connector });
    install(tool, t.bin || 'install', t.install);
    for (const n of t.needs || []) if (typeof n === 'object') install(tool, n.bin, n.install);
  }
  return out;
}

const headers = process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
const get = async (url, opts = {}) => {
  try {
    return await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), ...opts });
  } catch (e) {
    return { ok: false, status: e.cause?.code || e.name };
  }
};

// One check → null when fine, else what is wrong.
const run = {
  async plugin({ id, repo }) {
    const [name, market] = id.split('@');
    const res = await get(`https://raw.githubusercontent.com/${repo}/HEAD/.claude-plugin/marketplace.json`);
    if (!res.ok) return `${repo} has no readable .claude-plugin/marketplace.json (${res.status})`;
    const mp = await res.json();
    if (mp.name !== market) return `${repo}'s marketplace is now named "${mp.name}", not "${market}"`;
    if (!(mp.plugins || []).some((p) => p.name === name)) return `${repo} no longer lists a plugin "${name}"`;
    return null;
  },
  // Any HTTP answer means the host is up; MCP endpoints refuse a bare GET.
  async host(h) {
    const res = await get(`https://${h}/`, { method: 'HEAD' });
    return typeof res.status === 'number' ? null : `${h} does not answer (${res.status})`;
  },
  // github.com pages answer 503 to scripts: ask the API whether the file is still there.
  async url(u) {
    const gh = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([^/]+)\/([^#?]+)/.exec(u);
    const res = gh ? await get(`https://api.github.com/repos/${gh[1]}/contents/${gh[3]}?ref=${gh[2]}`, { headers }) : await get(u);
    return res.ok ? null : `${u} answers ${res.status}`;
  },
  async brew(f) {
    const res = await get(`https://formulae.brew.sh/api/formula/${f}.json`);
    return res.ok ? null : `Homebrew has no formula "${f}" (${res.status})`;
  },
  // winget-pkgs keeps manifests at manifests/<first letter>/<Id with dots as folders>.
  async winget(id) {
    const res = await get(`https://api.github.com/repos/microsoft/winget-pkgs/contents/manifests/${id[0].toLowerCase()}/${id.split('.').join('/')}`, { headers });
    return res.ok ? null : `winget has no package "${id}" (${res.status})`;
  },
  // ponytail: checks the CI runner's Ubuntu only; other distros keep their own names.
  async apt(p) {
    if (spawnSync('apt-cache', ['--version'], { stdio: 'ignore' }).status !== 0) return null; // not Ubuntu: CI checks it
    return spawnSync('apt-cache', ['show', p], { stdio: 'ignore' }).status === 0 ? null : `apt has no package "${p}" on this Ubuntu`;
  },
};

async function main() {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'defaults', 'catalog.json'), 'utf8'));
  const list = targets(catalog.catalog || catalog);
  const results = await Promise.all(list.map(async (t) => ({ ...t, error: await run[t.kind](t.arg) })));
  const bad = results.filter((r) => r.error);
  for (const r of results) console.log(`${r.error ? 'FAIL' : 'ok  '} ${r.tool}: ${r.what}${r.error ? ` → ${r.error}` : ''}`);
  const report = bad.length
    ? `The weekly catalog check found ${bad.length} stale entr${bad.length > 1 ? 'ies' : 'y'} in \`defaults/catalog.json\`:\n\n` +
      bad.map((r) => `- **${r.tool}**, ${r.what}: ${r.error}`).join('\n') +
      '\n\nUntil it is fixed, a user can override the entry in a `catalog.json` next to their `preflight.json`.'
    : '';
  if (process.argv[2]) fs.writeFileSync(process.argv[2], report);
  return bad.length ? 1 : 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) process.exitCode = await main();
