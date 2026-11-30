<h1 align="center">preflight-env</h1>

<p align="center">Your agent's checklist before takeoff. Answer a few questions, get a Claude Code that knows your tools, and a check at every session that they still work. Turbulence not included.</p>

<p align="center"><sub>v0.1.0 · Claude Code plugin · Node (stdlib only) · macOS, Linux, Windows · MIT</sub></p>

<p align="center"><a href="#features">Features</a> · <a href="#install">Install</a> · <a href="#usage">Usage</a> · <a href="#development">Development</a> · <a href="README.fr.md">Français</a></p>

## Features

- **A setup questionnaire.** `/preflight` asks where your code, docs, tasks and team chat live, how Claude should work with you and which languages you write, then proposes exactly what to install. Nothing happens before you say yes.
- **Knows the tools.** GitHub and GitLab through their CLIs (`gh`, `glab`; GitHub's MCP server as a fallback), Obsidian, Notion, Confluence, Jira, Linear, Slack through their official servers, ponytail, caveman, rtk, UI plugins, and 12 language servers. Already connected through claude.ai? It sees it and installs nothing.
- **Checked at every session start.** A hook verifies your tools in ~0.1 s and tells Claude what broke, so it can offer the fix.
- **Plugins that really work.** `doctor` checks each one is installed, enabled, that its manifests parse and the programs it calls exist, and runs smoke tests (ponytail must print its banner). It also catches hidden dependencies, like rtk needing a real `rg` binary.
- **Clean commits by default.** Conventional Commits on one line, and no `Co-Authored-By` trailer: your commits are yours. Switch to a format with a body, or your own rules, in one question.
- **Git that runs itself.** Talk about a bug or an idea you will not fix now and Claude offers to open the issue, in your format, with the right label (`bug`, `enhancement`, `documentation`, `question`, plus your own). Finish a piece of work and it offers the release: next version from your commits (`feat` minor, `fix` patch), a changelog draft, then tag and push only when you say yes. It even spots a CHANGELOG version that was never tagged.
- **Your secrets stay yours.** Logins and tokens are steps you run yourself; nothing asks for a token in the chat or writes one to a file.
- **Safe.** Every change to `settings.json` or `CLAUDE.md` is backed up first; `plan` shows everything before `apply` does it.
- **Doc templates and an audit.** Defaults ship with the plugin, your own live in your profile; `audit` checks one repo or a whole folder against them.
- **Your profile is yours.** Answers live in `~/.config/preflight-env/`, outside the plugin: keep it in git and get the same setup on every machine.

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
| `/issue` | open an issue from the conversation, or close one a commit implements |

The same engine runs from a terminal: `node bin/preflight.mjs scan | doctor | plan | apply [--dry-run] | audit [dir] [--all] | release [dir] | labels [dir] [--fix]`.

The profile, `~/.config/preflight-env/` (or `$PREFLIGHT_PROFILE`):

| File | Holds |
|---|---|
| `config.json` | your answers: language, level, the tools you picked and their settings, your git habits and labels |
| `conventions.md` | optional: your rules, imported into every session from `~/.claude/CLAUDE.md` |
| `templates/` | optional: your doc templates, replacing the defaults |

Adding a tool: `catalog.json` describes each one (`plugin`, `cli` or `folder`). Pull requests welcome; for a tool only you use, add it under `catalog` in your `config.json`.

## Development

`node --test bin/`, `claude plugin validate .`, and `claude --plugin-dir .` to try changes. Decisions and pitfalls in [docs/notes.md](docs/notes.md).

## License

MIT, see [LICENSE](LICENSE).
