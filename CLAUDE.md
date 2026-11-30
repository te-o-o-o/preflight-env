# preflight-env

A Claude Code plugin: an init questionnaire picks the user's tools from `catalog.json`, writes their profile, installs and checks what they picked; a SessionStart hook re-checks at every session.
Outside the global stack table on purpose: a Node script (stdlib only), because plugins such as ponytail already need node and a hook must start fast with no build step.

## Layout

| Part | Role | Rule |
|---|---|---|
| `catalog.json` | the tools it knows, the questions, commit styles, git defaults (commit types and bumps, labels, issue templates) | data only; every install command or URL verified against official docs before it lands; `install` keys are `darwin`, `linux`, `win32` |
| `bin/preflight.mjs` | scan, doctor, plan, apply, audit, release, labels, session-start | Node stdlib only; `session-start` must never fail a session; its only subprocess is local `git` (connectors are left to doctor) |
| `skills/preflight` | the questionnaire and every `/preflight` mode | asks through AskUserQuestion (4 questions × 4 options max per call); never handles a secret |
| `skills/project-docs` | writes docs from the templates | |
| `skills/release`, `skills/issue` | release flow, issues | never tag, push or create an issue without the user's yes |
| `templates/` | default doc templates | `## ` headings = sections `audit` requires; English and `.fr.md` twins change together |
| `hooks/hooks.json`, `.claude-plugin/` | plugin wiring | the hook calls `${CLAUDE_PLUGIN_ROOT}/bin/preflight.mjs` |
| profile, `~/.config/preflight-env/` | the user's answers, conventions, templates | never in this repo: the author's own is in `te-o-o-o/preflight-profile` |

## Commands

- test: `node --test bin/`
- validate: `claude plugin validate .`
- try: `claude --plugin-dir .`
- against a profile elsewhere: `PREFLIGHT_PROFILE=~/workspace/preflight-profile node bin/preflight.mjs doctor`
- Commit scopes: `catalog`, `cli`, `skills`, `templates`, `plugin`
- Release: bump `version` in `.claude-plugin/plugin.json` and the README badges → date the CHANGELOG → `chore: release X.Y.Z` → `git tag vX.Y.Z && git push --tags`

## Traps

- `CLAUDE_CONFIG_DIR` and `PREFLIGHT_PROFILE` are read at import time: tests set them before importing the module.
- A plugin can be installed under another marketplace name than the catalog's (caveman came through the plugin directory): match on the bare name.
- claude.ai connectors (Notion, Atlassian…) only show in `claude mcp list` (~5 s): check them in doctor, never in the hook.
- rtk rewrites `rg` to `rtk rg`, which needs a real ripgrep binary; Claude Code's own `rg` is a shell function rtk cannot run.
- Slack's MCP server needs a registered Slack app: use Slack's official plugin, not `claude mcp add`.
- GitHub's remote MCP server only takes a PAT header in Claude Code: the user sets `GITHUB_PERSONAL_ACCESS_TOKEN` themselves.
- Ponytail reads `PONYTAIL_DEFAULT_MODE` before its config file: the env var wins over what apply writes.
- Smoke tests run the plugin's own code: only for plugins whose hook has no side effect beyond its usual session start.
