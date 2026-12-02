# Changelog

## Unreleased

### Added

- A weekly CI check that every catalog entry still exists (plugin in its marketplace, connector host, Homebrew, winget and apt packages, install pages); a stale one opens an issue.
- Layers: tool defaults, your profile, a team layer in a repo (`.preflight/`) and local layers for some folders (`projects/<name>/` in your profile), merged with one rule (objects merge, values replace, `null` removes, files replace by name); `config` shows where each value comes from, `validate` checks every layer against `schema.json` and suggests the key you meant.
- Changelog pass: `changelog` lists the user-facing commits since the last tag that came after the last CHANGELOG edit and which fixes changed code without a test; `/changelog` writes the missing lines for users and offers the tests; doctor mentions it, `/release` runs it first. It never blocks a commit.
- Session start shows the config in force for the current folder: layers, tools, issues, releases, commit check, a release due, changes not in the changelog, problems; `"summary": false` turns it off.
- No changelog pass in a folder without a CHANGELOG.md or with releases off.
- Tools for one folder only: setup asks which of your tools are only for your work folder; Claude uses them there only, and doctor and apply cover them from anywhere.
- Setup takes the system language when you typed nothing but `/preflight`.
- Claude shows the commits it proposes (message and files of each) and waits for your yes before committing; `commits.propose: false` turns it off.
- Folder rules hold wherever Claude was started: the session lists the folders with other rules (what is off, which tools are used there), and a hook refuses `gh`/`glab issue create`, `release create`, `git tag`, the same through `gh api`/`glab api`, and the GitHub and GitLab MCP servers, in a folder where issues or releases are off. A folder layer with a mistake in it keeps both off until it is fixed.
- Setup asks as little as it can: code host, languages, Obsidian vault and experience are detected, git habits keep their defaults, ponytail, caveman and rtk are installed by default (a profile drops one with `null`), and Obsidian and Notion count for tasks too.
- Setup ends with a read-only check-up of the project it runs in.
- Commit check: a `commit-msg` hook that refuses messages outside the format, installed by default, left alone in repos that manage their own hooks, off per folder with `commits.check: false`.
- Commit rule and issue templates are Markdown files you can replace per layer.

- `/preflight`: a setup questionnaire (code host, docs, tasks, chat, working style, UI, languages) that proposes, then installs, what you picked.
- Catalog: GitHub (`gh`, MCP fallback), GitLab (`glab`), Obsidian, Notion, Confluence, Jira, Linear, Slack, ponytail, caveman, rtk (with its `rg` dependency), frontend-design, unslop, playwright, 12 language servers.
- `doctor`: installed, enabled, manifests, required programs, environment variables, claude.ai connectors, smoke tests.
- `plan` and `apply`: install, enable and configure, with backups of `settings.json` and `CLAUDE.md`.
- Commits by default: Conventional Commits on one line, no `Co-Authored-By` trailer (Claude Code's attribution turned off).
- Git: issue proposals with default labels (bug, enhancement, documentation, question, plus your own), `/issue` to open or close one, `/release` with the next version from your commits and a changelog draft, `labels` to create the missing ones, and a warning when a CHANGELOG version was never tagged.
- Session-start check, caveman by default with full prose for what matters, replies in your language.
- Doc templates (English only; a layer can add translated twins such as `README.fr.md`), `audit` of one project or a whole folder, and the `project-docs` skill.
