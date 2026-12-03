---
name: preflight
description: Configure, then check, the user's Claude Code environment (preflight-env) - a setup questionnaire that picks their tools (GitHub/gh, GitLab/glab, Obsidian, Notion, Confluence, Jira, Linear, Slack, ponytail, caveman, rtk, UI plugins, language servers), their git habits and per-folder rules (work, clients), then installs and checks everything; doctor; change a setting; customise commit rule, issue and doc templates; audit projects. Use when the user types /preflight, asks to configure, set up or check their environment or Claude Code, share their setup across machines, connect a tool, change a rule for some folders, or when the session-start hook reported preflight-env problems or no profile.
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
2. Inside a project (`scan.project` set), detect instead of asking, and say it in the recap:
   - code host: `scan.project.hosts` (this repo's origin and the repos next to it) → pick `github` and/or `gitlab`; a self-hosted GitLab hostname goes in the login step (`glab auth login --hostname <host>`);
   - languages: the `main: true` entries of `scan.project.languages` are picked, the others only mentioned ("Detected in automaty: Go (14 files) → gopls-lsp; also 1 JavaScript file, not picked");
   - git habits: no questions, the defaults apply (issues and releases offered, commit format checked, no Co-Authored-By, default labels). One recap line says so and that any of it changes by asking ("turn off issues on my work folder").
   Outside a project, or when nothing is detected, ask these as questions instead.
3. Questions, as few rounds as possible: pack up to 4 questions per AskUserQuestion call, all `multiSelect` except experience.
   - Never ask the language: use the one the user writes in; when they only typed `/preflight`, `scan.language` (the system language). Store it as `language`.
   - Never ask the experience when `scan.experience` answers it: plugins installed or 5+ projects → `advanced`. Only a fresh Claude Code (no plugin, under 5 projects) gets the question (new / used to it), in round 1.
   - Round 1: the first remaining scan questions.
   - Then the remaining scan questions (docs, tasks, chat, frontend…), plus the folders question packed into the last round:
     - `scan.project.contexts` not empty → "Do any of these folders need other rules (work, client)?", multiSelect, one option per detected folder with its repos and hosts ("~/work/acme: 9 repos on gitlab.example.com"), plus "None";
     - nothing detected → do not ask; the recap says, in one line, that a tool or a rule for some folders only can be added later by asking ("Jira only in ~/dev/client-x").
   - Never invent a path, a name or a value as an option to fill the 2-option minimum: options are things the scan found, or "None"/"Other".
   - A tool can be in several questions (Notion holds docs and tasks): ask once, and when it shows up again mark it "(already picked)".
   - Label = tool label, plus " (ready)" when `ready`, or " (found: <path>)" when it has `found` folders.
   - Description = `why`, then the status when not ready. Add "None" when there is room.
4. Follow-ups only when an answer needs one:
   - Obsidian → no question when the option has `found` vaults: take the first (most recently opened), name the others in the recap. Ask the path (through "Other") only when none is found.
   - Ponytail, caveman and rtk are default tools (picked by the tool layer): never offered, installed with the rest, one recap line says so. Someone who does not want one: `"tools": { "caveman": null }` in their profile.
   - A folder with other rules → its name is the folder's name (no question), then for that context, in one round (one question each, folders side by side up to 4):
     - "Rules in <folder>", multiSelect: "Offer issues", "Offer releases", "Check the commit format", "Apply my conventions and doc templates";
     - "Which tools are only for <folder>?", multiSelect, one option per tool picked in the docs, tasks and chat questions, plus "None". Skip it when none was picked.
     Write `projects/<name>/preflight.json` with `"match"` and only what differs (e.g. `"git": { "issues": false }`, `"commits": { "check": false }`, `"files": { "conventions.md": null, "templates": null }`). Tools only for that folder go in its `"tools"`, not in the profile: Claude uses them there only, but they are installed for the whole machine (plugins and connectors have no folder scope), so `plan` and `apply` cover them from anywhere.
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

Change one thing without the questionnaire. Find the right layer first: everywhere → profile; some folders → a local layer (create `projects/<name>/` with `"match"` if needed). Same for a tool: "Jira only at work" → `"tools": { "jira": {} }` in that folder's layer. Ask only about that thing (AskUserQuestion), edit the smallest key, `preflight validate`, `preflight config <key>` to show the result, then plan → confirm → apply. A new tool unknown to the catalog → add it in the layer's `catalog.json`, same shape as the plugin's `defaults/catalog.json`.

## templates

`preflight config templates` lists the doc templates in use and their layer. To change one, copy it from the plugin's `defaults/templates/` into the layer's `templates/` (same path) and edit; to drop one, `"files": { "templates/<path>": null }`. Same for `commits.md` and `issues/<kind>.md`. `## ` headings are the sections `audit` requires; a translated twin (`README.fr.md`) is opt-in: add it to the layer, then keep both in sync. After a change, `preflight audit <projects folder> --all` and show the impact.

## audit

`preflight audit <dir>` or `preflight audit <folder> --all` (each project uses its own layers). Report per project; offer fixes; apply only those picked. Before writing in a project, `git status` must be clean, else ask. Use the project-docs skill for the writing.
