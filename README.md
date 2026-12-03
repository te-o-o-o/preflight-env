<h1 align="center">preflight-env</h1>

<p align="center">Configure Claude Code once, fly everywhere. Your tools, your conventions and your git rules, set from a few questions, different per folder when they need to be, and checked at every session. Turbulence not included.</p>

<p align="center"><sub>v0.1.0 · Claude Code plugin · Node (stdlib only) · macOS, Linux, Windows · MIT</sub></p>

<p align="center"><a href="#features">Features</a> · <a href="#install">Install</a> · <a href="#usage">Usage</a> · <a href="#development">Development</a></p>

## Features

- **Configured in a few questions.** `/preflight` detects what it can (your code host from your repos' remotes, your languages from the project's files, your Obsidian vault, how used to Claude Code you are), asks the rest in two or three rounds (docs, tasks, chat, UI work, folders with other rules), then proposes exactly what to install. Ponytail, caveman and rtk come by default. Nothing happens before you say yes.
- **Different rules per folder.** Strict defaults, your profile on top, team and per-folder layers above it (your work folder can have other rules than your side projects), all merged the same way and checked against a schema. Keep your profile in git and get the same setup on every machine. Folder rules hold wherever Claude was started: the session tells it which folders have other rules, and a hook refuses an issue, a release or a tag in a folder where they are off.
- **Knows the tools.** GitHub and GitLab through their CLIs (`gh`, `glab`; GitHub's MCP server as a fallback), Obsidian, Notion, Confluence, Jira, Linear, Slack through their official servers, ponytail, caveman, rtk, UI plugins, and 12 language servers. Already connected through claude.ai? It sees it and installs nothing.
- **Clean commits by default.** Conventional Commits on one line, no `Co-Authored-By` trailer, and a `commit-msg` check that refuses anything else (left alone in repos that manage their own hooks). Your own rule is one Markdown file away. Claude shows the commits it proposes, message and files, and waits for your yes (`"commits": { "propose": false }` to skip it).
- **Git that runs itself.** Talk about a bug or an idea you will not fix now and Claude offers to open the issue, in your format, with the right label (`bug`, `enhancement`, `documentation`, `question`, plus your own). Finish a piece of work and it offers the release: next version from your commits (`feat` minor, `fix` patch), a changelog draft, then tag and push only when you say yes. It even spots a CHANGELOG version that was never tagged.
- **A changelog pass, never a gate.** Quick and messy commits stay possible: `/changelog` catches up later, from the user-facing commits that came after the last CHANGELOG edit, written for users, its translated twin included when there is one, and suggests regression tests for fixes that have none. Doctor mentions it, release runs it first; nothing ever blocks a commit for it.
- **Doc templates and an audit.** Defaults ship with the plugin, your own live in your profile; `audit` checks one repo or a whole folder against them.
- **Kept true at every session start.** A hook verifies your tools in ~0.1 s, shows the config in force for the folder you are in (layers, tools, issues, releases, commit check, a release due) and tells Claude what broke, so it can offer the fix. `"summary": false` keeps it quiet.
- **Plugins that really work.** `doctor` checks each one is installed, enabled, that its manifests parse and the programs it calls exist, and runs smoke tests (ponytail must print its banner). It also catches hidden dependencies, like rtk needing a real `rg` binary.
- **Your secrets stay yours.** Logins and tokens are steps you run yourself; nothing asks for a token in the chat or writes one to a file.
- **Safe.** Every change to `settings.json` or `CLAUDE.md` is backed up first; `plan` shows everything before `apply` does it.

## Install

In Claude Code:

```
/plugin install preflight-env --marketplace te-o-o-o/preflight-env
```

Restart Claude Code, then run `/preflight`. Requires Node 18+ (already there if you use plugins such as ponytail or playwright).

## Usage

| In Claude Code | What it does |
|---|---|
| `/preflight` | the questionnaire on a new machine, `doctor` afterwards |
| `/preflight doctor` | what works, what does not, and the fix |
| `/preflight set` | change one thing (add Linear, switch ponytail to lite…) |
| `/preflight templates` | customise the doc templates |
| `/preflight audit` | check your projects against the templates |
| `/release` | propose the next version, then bump, changelog, tag, push |
| `/changelog` | the changelog pass: missing user-facing changes, tests suggested for fixes |
| `/issue` | open an issue from the conversation, or close one a commit implements |

The same engine runs from a terminal: `node bin/preflight.mjs scan | doctor | plan | apply [--dry-run] | audit [dir] [--all] | release [dir] | changelog [dir] | labels [dir] [--fix] | config [key] | validate`.

## Configuration

Four layers with the same shape; the last one that applies wins:

| Layer | Where | For |
|---|---|---|
| tool | the plugin's `defaults/` | strict defaults: one-line Conventional Commits, no trailer, commit check on |
| profile | `~/.config/preflight-env/` | you, everywhere |
| team | `<repo>/.preflight/` | a team that commits it in a repo |
| local | `~/.config/preflight-env/projects/<name>/` | you, on the folders listed in its `match`, without touching the repos |

Each layer may hold:

| File | Holds |
|---|---|
| `preflight.json` | settings: language, tools and their settings, `commits`, `git` (issues, releases, tag, commit types, labels), `audit` |
| `catalog.json` | tools of your own, same shape as `defaults/catalog.json` |
| `conventions.md` | your rules, given to Claude at every session |
| `commits.md` | the commit rule |
| `issues/<kind>.md` | issue templates (`bug`, `enhancement`, or your own kinds) |
| `templates/…` | doc templates, checked by `audit` |

One rule everywhere: objects merge key by key, values replace, `null` removes; a file replaces the one at the same path below it, and `"files": { "templates/CLAUDE.md": null }` removes one. `schema.json` lists every key: a typo is an error with a suggestion, not a silent no-op. `preflight config` shows each value and the layer it comes from. A tool works the same way: `"tools": { "jira": {} }` in your work folder's layer means Claude uses Jira there and nowhere else; it is still installed once for the whole machine.

A work folder where you want no issues, no releases, no commit check and none of your personal conventions, without writing anything in the team's repos:

```json
// ~/.config/preflight-env/projects/work/preflight.json
{ "match": ["~/work"], "git": { "issues": false, "releases": false }, "commits": { "check": false },
  "files": { "conventions.md": null, "templates": null } }
```

Adding a tool for everyone: a pull request on `defaults/catalog.json`.

## Development

`node --test bin/*.test.mjs`, `claude plugin validate .`, and `claude --plugin-dir .` to try changes. Decisions and pitfalls in [docs/notes.md](docs/notes.md).

## License

MIT, see [LICENSE](LICENSE).
