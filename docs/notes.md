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
