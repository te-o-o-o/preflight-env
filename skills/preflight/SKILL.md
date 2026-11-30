---
name: preflight
description: Set up and check the user's Claude Code environment (preflight-env) - an init questionnaire that picks their tools (GitHub/gh, GitLab/glab, Obsidian, Notion, Confluence, Jira, Linear, Slack, ponytail, caveman, rtk, UI plugins, language servers) and installs them; doctor; change a setting; edit doc templates; audit projects. Use when the user types /preflight, asks to set up or check their environment, connect a tool, or when the session-start hook reported preflight-env problems or no profile.
---

# preflight

CLI: `node <this skill's base directory>/../../bin/preflight.mjs <command>`, called `preflight` below.
Profile (the user's, outside the plugin): `~/.config/preflight-env/` (or `$PREFLIGHT_PROFILE`): `config.json`, optional `conventions.md`, optional `templates/`. `preflight` with no command prints the exact path.

Mode from the argument: none or `init` → **init** when there is no profile, else **doctor**. `doctor`, `set`, `templates`, `audit` → that mode.
Talk in the user's language. For a beginner, one short sentence per new term (MCP, plugin, LSP, CLI).

## init

1. `preflight scan` → JSON: OS, current profile (if any), the questions, each option with `ready` and `status`. Never ask about something the scan can answer.
2. Round 1, AskUserQuestion: language (English / Français), experience with coding agents (new / used to it), and the `code` question.
3. Rounds 2 and 3: the remaining questions from the scan, at most 4 per AskUserQuestion call, all `multiSelect`.
   - Option label = tool label, plus " (ready)" when `ready`. Description = `why`, then the status when not ready.
   - Add a "None" option when there is room. AskUserQuestion allows 4 options: for `languages`, detect the languages the user writes (extensions in the current repo and in sibling repos), offer the 4 most likely, and let "Other" take the rest.
   - Pre-select nothing; mention what is already ready in the question text.
4. Follow-ups only when needed:
   - Obsidian picked → ask the vault path (free text through "Other"); check it exists.
   - Caveman picked → keep the default full-prose cases unless the user wants to change them.
   - Ponytail picked → level (lite / full / ultra), default full.
   - Git habits (one multiSelect question, both on by default): "Offer to open an issue when we mention a bug or an idea", "Offer a release when finished work is committed". Unticked → `git.issues` / `git.releases` false. Labels: the defaults (bug, enhancement, documentation, question) always; ask whether the user has labels of their own to add (OS, ci…), and store them under `git.labels` (`{ "name": { "color": "hex without #", "description": "…" } }`).
   - Commit format (one question): Conventional Commits on one line (recommended, the default) / Conventional Commits with a short body / my own rules (`none`). Then say in one line that Claude never adds a Co-Authored-By trailer by default; only if the user asks for it, set `commits.attribution: true`.
5. Write `config.json` (create the folder). Leave out `commits` when the user kept the defaults:
   ```json
   { "language": "fr", "level": "beginner|advanced", "author": "<git config user.name>",
     "tools": { "<tool id>": { <params, e.g. "vault": "~/Notes", "level": "full"> } },
     "commits": { "style": "conventional|conventional-body|none", "attribution": true },
     "git": { "issues": true, "releases": true, "labels": { } } }
   ```
   A re-run keeps what the user did not change. Never write secrets in it.
6. `preflight plan` → show the plan as a short list: what will be installed, enabled, written; what is left to the user. Ask once to go ahead (AskUserQuestion: apply all / let me pick / not now).
7. `preflight apply [tool...]`. It backs up `settings.json` and `CLAUDE.md` into `~/.claude/backups/` before writing.
8. A tool that fails to install: say why. If it has a `fallback` (GitHub → GitHub MCP when gh cannot be installed), offer it, add it to the profile, apply again.
9. Steps left to the user, one per line, exactly as `apply` printed them: logins (`! gh auth login` runs in this session), `/mcp` authentication, environment variables for tokens. Never ask for a token in the chat and never write one to a file.
10. `preflight doctor` → final state. New plugins load at the next start: tell the user to restart Claude Code.
11. In a GitHub or GitLab repo: `preflight labels` and offer `preflight labels --fix` to create the missing ones.
12. Offer to keep the profile in git (it is their setup, portable to another machine).

## doctor

`preflight doctor`. Summarise what fails and why in a few lines. Anything fixable → offer `preflight apply` (show `preflight plan` first). All green → one line.

## set

Change one thing without the whole questionnaire: read `config.json`, ask only about that thing (AskUserQuestion), edit, then plan → confirm → apply. Adding a tool not in the catalog: add it under `catalog` in `config.json` with the same shape as the entries of the plugin's `catalog.json` (kind `plugin`, `cli` or `folder`).

## templates

Templates are `templates/` in the profile when it exists, else the plugin's defaults. To customise: copy the defaults into the profile first. `## ` headings are the sections `audit` requires; keep each file and its `.fr.md` twin in sync. After a change, run `preflight audit <projects folder> --all` and show the impact.

## audit

`preflight audit <dir>` or `preflight audit <folder> --all`. Report per project; offer fixes; apply only those the user picks. Before writing in a project, `git status` must be clean (that is the snapshot), else ask. New files come from the templates with the project's real name, pitch, version and stack read from the repo; leave an HTML comment where something is unknown, never invent it. Use the project-docs skill for the writing.
