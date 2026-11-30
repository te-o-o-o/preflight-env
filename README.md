<h1 align="center">agent-env-configurator</h1>

<p align="center">The same Claude Code setup in every session, on every machine. Your agent finally stops forgetting how you work.</p>

<p align="center"><sub>unreleased · Node (stdlib only) · macOS, Linux, Windows · MIT</sub></p>

<p align="center"><a href="#features">Features</a> · <a href="#install">Install</a> · <a href="#usage">Usage</a> · <a href="#development">Development</a> · <a href="README.fr.md">Français</a></p>

## Features

- **One config file.** `config.json` holds caveman, the ponytail level, rtk, commit attribution and the plugin list.
- **Checked at every session start.** A hook verifies rtk, the plugins and the settings in ~0.1 s, and tells the agent what is wrong so it can offer a fix.
- **Plugins that really work.** `doctor` checks each plugin is installed, enabled as configured, that its manifests parse and its interpreters exist, and runs a smoke test (ponytail's activation hook prints its banner). Missing ones are installed on request.
- **Caveman by default, prose when it matters.** Short replies, except for reviews, architecture, incidents and whatever you ask to have explained.
- **Doc templates and an audit.** `templates/` is what every project must have; `audit` checks one repo or a whole folder against it.
- **Interactive.** The `/env` skill changes settings, plugins and templates through questions.
- **Safe.** `install` backs up every file it replaces into `~/.claude/backups/`, and has `--dry-run`.

## Install

Requires Node 18+ and [Claude Code](https://claude.com/claude-code).

```sh
git clone https://github.com/te-o-o-o/agent-env-configurator
cd agent-env-configurator
node bin/agent-env.mjs install --dry-run   # see what it would change
node bin/agent-env.mjs install
node bin/agent-env.mjs plugins --fix       # install the plugins from config.json
```

Edit `config.json` first: the plugins, the author name and the global `CONVENTIONS.md` are the author's own.

## Usage

In Claude Code: `/env` (status), or ask it to change a setting, add a plugin, edit a template or audit your projects.

On the command line, `node bin/agent-env.mjs`:

| Command | What it does |
|---|---|
| `doctor` | check everything, run plugin smoke tests |
| `install [--dry-run]` | link global files and skills into `~/.claude`, apply the settings |
| `plugins [--fix] [id...]` | list, or install and enable, the plugins that differ from `config.json` |
| `audit [dir] [--all]` | check a project, or every git repo under `dir`, against `templates/` |
| `session-start` | the SessionStart hook output |

The repo stays live: `~/.claude/agent-env` points to it, so a `git pull` is all another machine needs.

## Development

`node --test bin/`. Decisions and pitfalls in [docs/notes.md](docs/notes.md).

## License

MIT, see [LICENSE](LICENSE).
