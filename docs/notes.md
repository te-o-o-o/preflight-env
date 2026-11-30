# Notes

## Decisions

- No plugin of our own: skills linked into `~/.claude/skills` and a hook in `settings.json` are edited live, while a plugin is copied into the plugin cache and needs a reinstall after each change.
- One pointer, `~/.claude/agent-env` → this repo: skills and the hook never depend on where the repo was cloned.
- No commit skill: `CONVENTIONS.md` is loaded in every session, so the format is always there; the `attribution` setting removes the trailer Claude Code added against it.
- Caveman has no hook of its own (skill only): the session-start hook injects the "on by default" rule.
- Ponytail activates itself through its own SessionStart hook; we only check it and run that hook as a smoke test.
- The audit is driven by the templates: change a heading in `templates/` and the audit follows.

## Pitfalls

- Installing a plugin only takes effect after restarting Claude Code.

## Verified, per OS

| OS | Status |
|---|---|
| macOS | tests, doctor, audit, install --dry-run run |
| Linux | not run yet |
| Windows | not run yet (symlinks: folders use junctions, files need Developer Mode) |

"CI compiles it" only means it compiles.
