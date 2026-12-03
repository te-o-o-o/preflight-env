# preflight-env

A Claude Code plugin that configures the environment: an init questionnaire picks the user's tools from `catalog.json`, writes their profile, installs and checks what they picked; a SessionStart hook re-checks at every session.
Outside the global stack table on purpose: a Node script (stdlib only), because plugins such as ponytail already need node and a hook must start fast with no build step.

## Layout

| Part | Role | Rule |
|---|---|---|
| `defaults/` | the tool layer: `preflight.json`, `catalog.json`, `commits.md`, `issues/`, `templates/` | strict defaults; every install command or URL in the catalog verified against official docs before it lands; `install` keys are `darwin`, `linux`, `win32` |
| `schema.json` | every key a layer may hold | closed objects (`additionalProperties: false`) wherever a key can be mistyped; a new setting starts here |
| `bin/preflight.mjs` | layers (resolve, merge, validate), scan, doctor, plan, apply, config, audit, release, labels, session-start, pre-tool | Node stdlib only; `session-start` and `pre-tool` must never fail a session or a tool call; their only subprocess is local `git` (connectors are left to doctor); `pre-tool` runs on every Bash call and every GitHub or GitLab MCP call, so it returns before `resolve` unless the command is guarded |
| `bin/catalog-check.mjs` | weekly check that every catalog entry still exists (`.github/workflows/catalog.yml`, issue labelled `catalog`) | a new kind of entry (install command, source) must be taught to `targets()` first, the test fails otherwise |
| `skills/preflight` | the questionnaire and every `/preflight` mode | asks through AskUserQuestion (4 questions × 4 options max per call); never handles a secret |
| `skills/release`, `skills/issue`, `skills/changelog` | release flow, issues, the changelog pass | never tag, push or create an issue without the user's yes; never make the changelog or tests a per-commit gate |
| `skills/project-docs` | writes docs from the resolved templates | |
| `hooks/hooks.json`, `.claude-plugin/` | plugin wiring | the hook calls `${CLAUDE_PLUGIN_ROOT}/bin/preflight.mjs` |
| user layers | `~/.config/preflight-env/` (+ `projects/<name>/`), `<repo>/.preflight/` | never in this repo: the author's own profile is `te-o-o-o/preflight-profile` |

## Commands

- test: `node --test bin/*.test.mjs`
- validate: `claude plugin validate .`
- catalog check (network): `node bin/catalog-check.mjs`
- try: `claude --plugin-dir .`
- against a profile elsewhere: `PREFLIGHT_PROFILE=~/workspace/preflight-profile node bin/preflight.mjs doctor`
- Commit scopes: `catalog`, `schema`, `cli`, `skills`, `templates`, `plugin`
- Release: bump `version` in `.claude-plugin/plugin.json` and the README badges → date the CHANGELOG → `chore: release X.Y.Z` → `git tag vX.Y.Z && git push --tags`

## Traps

- `CLAUDE_CONFIG_DIR` and `PREFLIGHT_PROFILE` are read at import time: tests set them before importing the module.
- A layer with any schema error is skipped whole and reported: half a layer applied is worse than none. Its tool-setting mistakes are reported too, or fixing one typo would only reveal the next.
- SessionStart `additionalContext` is capped at 10,000 characters: conventions are inlined only while the whole context stays under 9,500, else Claude is told to read the file.
- The commit-msg hook is plain sh with the commit types baked in: git runs it outside Claude Code, and it must not depend on the plugin's versioned cache path. Doctor rewrites it when the config changes; it never touches a repo with `core.hooksPath` or a hook of its own.
- A plugin can be installed under another marketplace name than the catalog's (caveman came through the plugin directory): match on the bare name.
- claude.ai connectors (Notion, Atlassian…) only show in `claude mcp list` (~5 s): check them in doctor, never in the hook.
- rtk rewrites `rg` to `rtk rg`, which needs a real ripgrep binary; Claude Code's own `rg` is a shell function rtk cannot run.
- Slack's MCP server needs a registered Slack app: use Slack's official plugin, not `claude mcp add`.
- GitHub's remote MCP server only takes a PAT header in Claude Code: the user sets `GITHUB_PERSONAL_ACCESS_TOKEN` themselves.
- Ponytail reads `PONYTAIL_DEFAULT_MODE` before its config file: the env var wins over what apply writes.
- github.com pages answer 503 to scripts: the catalog check reads GitHub files through the API.
- Smoke tests run the plugin's own code: only for plugins whose hook has no side effect beyond its usual session start.
