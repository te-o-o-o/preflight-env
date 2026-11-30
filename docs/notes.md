# Notes

## Decisions

- A plugin for the code, a profile in `~/.config/preflight-env/` for the user's data: the plugin cache is replaced on every update, the profile is edited live and can be a git repo.
- The questionnaire is a skill (Claude asks through AskUserQuestion), not a terminal wizard: no UI code, and Claude can explain each option to a beginner. The CLI does the deterministic part (scan, plan, apply).
- Three kinds of tool: `plugin` (installed from a marketplace), `cli` (binary on PATH), `folder` (an Obsidian vault is Markdown files: allowing the folder is enough, no server).
- Official plugins over raw `claude mcp add`: Notion, Atlassian, Linear and Slack all ship one in Anthropic's marketplace, which handles each server's quirks (Slack's registered app).
- GitHub and GitLab through `gh` and `glab` first: one CLI covers PRs, issues, CI and releases. GitHub's MCP server is only offered when `gh` cannot be installed.
- Conventions are imported from `~/.claude/CLAUDE.md` (`@~/.config/preflight-env/conventions.md`) rather than injected by the hook: no 10,000-character cap, and the user sees where they come from.
- Caveman has no hook of its own: the session hook injects "on by default, full prose for…" when the profile picks it.
- Commit format and no trailer are defaults of the tool, not of a profile: the hook injects the format (`commitStyles` in `catalog.json`, `conventional` unless the profile picks another or `none`), and doctor turns Claude Code's `attribution` off unless the profile sets `commits.attribution: true`. Without the setting, Claude Code's own instructions add `Co-Authored-By` whatever the format says.

- Git defaults come from the author's own projects: Conventional Commits, tags `vX.Y.Z`, `feat` bumps the minor and `fix` the patch, and before 1.0 a breaking change only bumps the minor. Issues: a capitalised user-facing title, a context paragraph, `## Behaviour`, `## Still open`.
- The session hook runs `git` (local, ~20 ms) to tell Claude where issues go and whether a release is due: the one subprocess it allows itself.
- Issue and release proposals are instructions in the session context, not hooks on every message: Claude judges when something is "not done now" far better than a keyword match.
- Labels are added to a repo only by `labels --fix`, never deleted.

## Pitfalls

- A new plugin only loads after restarting Claude Code.
- `claude mcp list` health-checks every server: ~5 s, too slow for the session hook.
- glab has no documented Windows or Linux one-liner: the catalog links to its install page.

## Verified, per OS

| OS | Status |
|---|---|
| macOS | tests, `claude plugin validate`, scan, doctor, plan, session-start run on a real setup |
| Linux | not run yet |
| Windows | not run yet |

"CI compiles it" only means it compiles.
