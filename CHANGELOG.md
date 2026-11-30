# Changelog

## Unreleased

### Added

- `/preflight`: a setup questionnaire (code host, docs, tasks, chat, working style, UI, languages) that proposes, then installs, what you picked.
- Catalog: GitHub (`gh`, MCP fallback), GitLab (`glab`), Obsidian, Notion, Confluence, Jira, Linear, Slack, ponytail, caveman, rtk (with its `rg` dependency), frontend-design, unslop, playwright, 12 language servers.
- `doctor`: installed, enabled, manifests, required programs, environment variables, claude.ai connectors, smoke tests.
- `plan` and `apply`: install, enable and configure, with backups of `settings.json` and `CLAUDE.md`.
- Commits by default: Conventional Commits on one line, no `Co-Authored-By` trailer (Claude Code's attribution turned off); a format with a body or your own rules on request.
- Git: issue proposals with default labels (bug, enhancement, documentation, question, plus your own), `/issue` to open or close one, `/release` with the next version from your commits and a changelog draft, `labels` to create the missing ones, and a warning when a CHANGELOG version was never tagged.
- Session-start check, caveman by default with full prose for what matters, replies in your language.
- Doc templates, `audit` of one project or a whole folder, and the `project-docs` skill.
