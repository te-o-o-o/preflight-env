---
name: preflight
description: Set up and check the user's Claude Code environment (preflight-env) - a setup questionnaire that picks their tools (GitHub/gh, GitLab/glab, Obsidian, Notion, Confluence, Jira, Linear, Slack, ponytail, caveman, rtk, UI plugins, language servers), their git habits and per-folder rules (work, clients), then installs and checks everything; doctor; change a setting; customise commit rule, issue and doc templates; audit projects. Use when the user types /preflight, asks to set up or check their environment, connect a tool, change a rule for some folders, or when the session-start hook reported preflight-env problems or no profile.
---

# preflight

CLI: `node <this skill's base directory>/../../bin/preflight.mjs <command>`, called `preflight` below. With no command it prints its usage and the profile path.

## How configuration works (explain it this way when asked)

Layers, same shape everywhere, the last one wins:

| Layer | Folder | Use |
|---|---|---|
| tool | the plugin's `defaults/` | strict defaults, never edited |
| profile | `~/.config/preflight-env/` | the user, everywhere |
| team | `<repo>/.preflight/` | committed in a repo, for a team that adopts it |
| local | `~/.config/preflight-env/projects/<name>/` | the user, on the folders in its `"match"`; never written in the repo |

Each layer may hold `preflight.json` (settings, checked against the plugin's `schema.json`), `catalog.json` (extra tools), `conventions.md`, `commits.md`, `issues/<kind>.md`, `templates/…`.
Rules: objects merge key by key, values replace, `null` removes; a file replaces the file of the same path below it; `"files": { "templates/CLAUDE.md": null }` removes one. Unknown keys are errors.
`preflight config [key]` shows the resolved value and its layer; `preflight validate` checks every layer. Edit the layer the change belongs to, never the tool defaults. Put `"$schema": "https://raw.githubusercontent.com/te-o-o-o/preflight-env/main/schema.json"` at the top of every `preflight.json` you write.

Dry run: when the session context or a command says `PREFLIGHT_DRY_RUN` is set, go through every step for real (questions, profile written in the test profile folder) but say plainly that apply and labels only preview. Never work around it.

Mode from the argument: none or `init` → **init** when there is no profile, else **doctor**. `doctor`, `set`, `context`, `templates`, `audit` → that mode.
Talk in the user's language. For a beginner, one short sentence per new term (MCP, plugin, LSP, CLI, layer).

## init

1. `preflight scan` → JSON: OS, current config, the questions with each option `picked`, `ready`, `status`. Never ask what the scan answers.
2. Round 1, AskUserQuestion: language (English / Français), experience with coding agents (new / used to it), and the first question of the scan.
3. Next rounds: the remaining scan questions, at most 4 per AskUserQuestion call, all `multiSelect`.
   - A tool can be in several questions (Notion holds docs and tasks): ask once, and when it shows up again mark it "(already picked)".
   - Label = tool label, plus " (ready)" when `ready`. Description = `why`, then the status when not ready. Add "None" when there is room.
   - `languages`: inside a project (`scan.project` set), do not ask: the languages detected from its files with `main: true` are picked, the others only mentioned, and the recap says so in one line ("Detected in automaty: Go (14 files) → gopls-lsp; also 1 JavaScript file, not picked"); the user can still change it at the plan step. Ask only outside a project or when nothing is detected: then offer the 4 most likely from sibling repos, "Other" takes the rest.
4. Follow-ups only when needed:
   - Obsidian → the vault path (through "Other"); check it exists.
   - Ponytail → level (lite / full / ultra), default full. Caveman → keep the default full-prose cases unless the user wants others.
   - Git habits, one multiSelect question, all on by default: "Offer to open an issue when we mention a bug or an idea", "Offer a release when finished work is committed", "Block commits outside the format (commit-msg check)". Unticked → `git.issues`, `git.releases`, `commits.check` false.
   - Labels: the defaults (bug, enhancement, documentation, question) always; ask for the user's own (OS, ci…) → `git.labels`.
   - Commit format: the default rule (Conventional Commits, one line, no trailer) or their own → copy the plugin's `defaults/commits.md` into the profile for them to edit. Say once that Claude never adds Co-Authored-By unless they ask (`commits.attribution: true`).
   - Other contexts: "Are there folders where the rules differ, like work or a client?" For each: a short name, the folder(s), then the same git-habit question for that context, and whether the personal conventions and doc templates apply there. Write `projects/<name>/preflight.json` with `"match"` and only what differs (e.g. `"git": { "issues": false }`, `"commits": { "check": false }`, `"files": { "conventions.md": null, "templates": null }`).
5. Write `preflight.json` in the profile (create the folder) with only what differs from the defaults:
   ```json
   { "$schema": "…", "language": "fr", "level": "beginner|advanced", "author": "<git config user.name>",
     "tools": { "<tool id>": { <its settings, e.g. "vault": "~/Notes", "level": "full"> } },
     "git": { "issues": false, "labels": { "macos": { "color": "c5def5", "description": "Only affects macOS" } } },
     "commits": { "check": false } }
   ```
   A re-run keeps what the user did not change. Never write a secret. Then `preflight validate`.
6. `preflight plan` → short list: installed, enabled, written; what is left to the user. Ask once (apply all / let me pick / not now).
7. `preflight apply [area...]`: backs up `settings.json` and every file it replaces into `~/.claude/backups/`.
8. A tool fails to install → say why; with a `fallback` (GitHub → its MCP server when gh cannot be installed), offer it.
9. Steps left to the user, exactly as `apply` printed them: logins (`! gh auth login`, `! glab auth login --hostname <host>`), `/mcp` authentication, token variables. Never ask for a token in the chat, never write one to a file.
10. `preflight doctor` → final state; new plugins load at the next start: tell the user to restart Claude Code.
11. In a GitHub or GitLab repo where issues are on: `preflight labels`, offer `--fix`.
12. Started inside a project: a read-only check-up in one short block, then offer each fix separately, never all at once:
    `preflight audit .` (gaps with the templates), `preflight changelog` (changes not in the CHANGELOG, fixes without a test), `preflight release` (a release due, a CHANGELOG version never tagged), the commit check state from `preflight doctor`. Example: "wrkspaces: 3 gaps with your templates, release v0.3.0 possible, 3 fixes without a test. Want the details?" Writing in the project needs a clean `git status` and the user's yes, dry run or not: those are project changes, not tool actions.
13. Offer to keep the profile in git (portable to another machine; `projects/` included, it never touches the repos).

## doctor

`preflight doctor` (it checks the current folder's layers, commit check and login too). Summarise what fails and why in a few lines; fixable → show `preflight plan`, offer `preflight apply`. All green → one line.

## set / context

Change one thing without the questionnaire. Find the right layer first: everywhere → profile; some folders → a local layer (create `projects/<name>/` with `"match"` if needed). Ask only about that thing (AskUserQuestion), edit the smallest key, `preflight validate`, `preflight config <key>` to show the result, then plan → confirm → apply. A new tool unknown to the catalog → add it in the layer's `catalog.json`, same shape as the plugin's `defaults/catalog.json`.

## templates

`preflight config templates` lists the doc templates in use and their layer. To change one, copy it from the plugin's `defaults/templates/` into the layer's `templates/` (same path) and edit; to drop one, `"files": { "templates/<path>": null }`. Same for `commits.md` and `issues/<kind>.md`. `## ` headings are the sections `audit` requires; keep each file and its `.fr.md` twin in sync. After a change, `preflight audit <projects folder> --all` and show the impact.

## audit

`preflight audit <dir>` or `preflight audit <folder> --all` (each project uses its own layers). Report per project; offer fixes; apply only those picked. Before writing in a project, `git status` must be clean, else ask. Use the project-docs skill for the writing.
