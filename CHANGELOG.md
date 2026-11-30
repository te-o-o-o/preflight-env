# Changelog

## Unreleased

### Added

- `agent-env doctor`: checks rtk (binary and hook), commit attribution, the ponytail default level and every plugin (installed, enabled as configured, manifests, interpreters, smoke test for ponytail).
- `agent-env install`: links `CLAUDE.md`, `CONVENTIONS.md` and the skills into `~/.claude`, adds the session-start hook, turns off commit attribution, sets the ponytail level. Backs up everything it replaces.
- `agent-env plugins --fix`: installs or enables the plugins listed in `config.json`.
- `agent-env audit`: checks a project, or every repo in a folder, against the doc templates.
- Session-start hook: caveman by default with full prose for what matters, environment problems reported at the start of the session.
- Skills `/env` (status, settings by questions, plugins, templates, audit) and `project-docs`.
