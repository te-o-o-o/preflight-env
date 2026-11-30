# agent-env-configurator

One repo for the agent environment: config, templates, global instructions, skills, and the `agent-env` CLI that checks and applies them.
Outside the global stack table on purpose: a Node script (stdlib only) because node is already required by ponytail's hooks, and a hook must start fast with no build step.

## Layout

| Part | Role | Rule |
|---|---|---|
| `config.json` | single source of truth | every setting the CLI or skills read lives here |
| `bin/agent-env.mjs` | doctor, install, plugins, audit, session-start | Node stdlib only; `session-start` must never fail a session and must stay fast (no subprocess) |
| `templates/` | doc files a project must have | `## ` headings = sections the audit requires; English and `.fr.md` twins change together |
| `global/` | `CLAUDE.md`, `CONVENTIONS.md` | linked into `~/.claude` by `install`; `RTK.md` belongs to `rtk init -g`, not here |
| `skills/` | `env`, `project-docs` | linked into `~/.claude/skills`; they call the CLI through `~/.claude/agent-env` |

## Commands

- test: `node --test bin/`
- check: `node bin/agent-env.mjs doctor`
- apply: `node bin/agent-env.mjs install --dry-run`, then without `--dry-run`
- audit everything: `node bin/agent-env.mjs audit ~/workspace --all`
- Commit scopes: `cli`, `config`, `templates`, `skills`, `global`

## Traps

- `CLAUDE_CONFIG_DIR` is read at import time: tests set it before importing the module.
- Plugins can be installed under another marketplace name than the config's (caveman came through the plugin directory): match on the bare name.
- Ponytail reads its default level from `PONYTAIL_DEFAULT_MODE`, then `~/.config/ponytail/config.json`: the env var wins over what `install` writes.
- Plugin smoke tests run the plugin's own code: only add one for a plugin you trust and whose hook has no side effect beyond its usual session start.
