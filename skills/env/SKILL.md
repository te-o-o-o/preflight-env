---
name: env
description: Manage the user's agent environment (agent-env-configurator) - show its status, change settings through questions, install or check plugins (ponytail, caveman, rtk...), edit the documentation templates, audit projects against them. Use when the user types /env, asks about their setup, plugins, caveman or ponytail defaults, rtk, doc templates, or when the session-start hook reported agent-env problems.
---

# env

Everything lives in the repo linked at `~/.claude/agent-env` (resolve it with `realpath ~/.claude/agent-env`).
CLI: `node ~/.claude/agent-env/bin/agent-env.mjs <command>`, called `agent-env` below.

| File | What it holds |
|---|---|
| `config.json` | the single source of truth: caveman, ponytail level, rtk, commit attribution, audit extras, plugin list |
| `templates/` | the doc files every project must have; `## ` headings are the sections the audit requires; `{{placeholders}}` are filled per project |
| `global/` | `CLAUDE.md` and `CONVENTIONS.md`, linked into `~/.claude` |
| `skills/` | this skill and `project-docs`, linked into `~/.claude/skills` |

Pick the mode from what the user asked. No argument → **status**.

## status
Run `agent-env doctor`. Summarise: what fails, the fix for each. All green → one line.

## set
Change a setting through questions, never by guessing:
1. Read `config.json`.
2. Ask with AskUserQuestion (current value marked, one question per setting, at most 4 per round): caveman on/off and its full-prose cases, ponytail level (off/lite/full/ultra), rtk required, commit attribution, plugin enabled/disabled.
3. Edit `config.json`, then `agent-env install` to apply (it backs up what it changes into `~/.claude/backups/`).
4. Caveman and context changes apply from the next session; say so.

## plugins
1. `agent-env doctor` shows each plugin: missing, wrong enabled state, broken (missing interpreter, bad manifest, failed smoke test).
2. Missing or wrong state: ask which to fix (AskUserQuestion, multiSelect), then `agent-env plugins --fix <id...>`. Never install without that answer.
3. New plugin: ask for its id and marketplace (`owner/repo`), add it to `config.json` `plugins`, then fix it. Add a `smoke` entry when the plugin has a hook that prints something checkable (see ponytail's).
4. Broken plugin: show the doctor line; reinstall only after asking.
5. Plugins load at session start: tell the user to restart Claude Code after an install.

## templates
1. List `templates/` (tree) and show the one asked about.
2. Edit through questions or from the user's text. Keep each English file and its `.fr.md` twin in sync in the same change.
3. Adding or renaming a `## ` heading changes what the audit requires: run `agent-env audit ~/workspace --all` and show the impact before keeping it.

## audit
1. `agent-env audit <dir>` for one project, `agent-env audit ~/workspace --all` for all of them.
2. Report per project, grouped: missing files, missing sections, out-of-sync twins, CHANGELOG format, LICENSE.
3. Offer fixes; apply only those the user picks. Before writing in a project, check `git status` is clean (that is the snapshot); if not, ask first. Fill new files from `templates/` with the project's real name, pitch, version and stack read from the repo, never invented content: leave an HTML comment where knowledge is missing. Write the French twin in the same pass.

## After any change to the repo
The repo is the user's, in git. Show the diff and propose one Conventional Commit line (`feat(templates): ...`, `chore(config): ...`); commit or push only if asked.
