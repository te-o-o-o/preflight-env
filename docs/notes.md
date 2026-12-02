# Notes

## Decisions

- Configuration in four layers (tool, profile, team, local), all the same shape, merged with RFC 7386 (objects merge, values replace, null removes) and files replaced by path. One rule for everything instead of one per feature; it is the order Claude Code itself uses for settings (user, project, local).
- The local layer lives in the profile (`projects/<name>/` with a `match` list), not in the repo: at work the repos are shared and nothing personal can be committed there.
- Values in JSON, prose in Markdown: a commit rule or an issue template is edited as a document, and Markdown can hold the good and bad examples that make a rule stick. Storage format changes nothing to how well Claude follows a rule; only the commit-msg hook enforces it.
- Lists users extend are objects (`audit.require`, caveman's `full_prose_for`): a layer adds, changes or removes one entry without rewriting the list.
- The schema is closed by default and opens only at named extension points (`catalog`, `git.labels`, `git.commitTypes`, files): the frame grows by a schema change, not by accident.
- Conventions are given by the session hook rather than imported from `~/.claude/CLAUDE.md`, so a local layer can drop or replace them per folder.
- A plugin for the code, a profile in `~/.config/preflight-env/` for the user's data: the plugin cache is replaced on every update, the profile is edited live and can be a git repo.
- The questionnaire is a skill (Claude asks through AskUserQuestion), not a terminal wizard: no UI code, and Claude can explain each option to a beginner. The CLI does the deterministic part (scan, plan, apply).
- Three kinds of tool: `plugin` (installed from a marketplace), `cli` (binary on PATH), `folder` (an Obsidian vault is Markdown files: allowing the folder is enough, no server).
- Official plugins over raw `claude mcp add`: Notion, Atlassian, Linear and Slack all ship one in Anthropic's marketplace, which handles each server's quirks (Slack's registered app).
- GitHub and GitLab through `gh` and `glab` first: one CLI covers PRs, issues, CI and releases. GitHub's MCP server is only offered when `gh` cannot be installed.
- Caveman has no hook of its own: the session hook injects "on by default, full prose for…" when the profile picks it.
- Commit rule, no trailer and the commit check are tool defaults: the hook gives `commits.md` to Claude, doctor turns Claude Code's `attribution` off unless a layer sets `commits.attribution: true` (without it, Claude Code's own instructions add `Co-Authored-By` whatever the rule says), and installs the commit-msg hook unless `commits.check` is false.

- Git defaults come from the author's own projects: Conventional Commits, tags `vX.Y.Z`, `feat` bumps the minor and `fix` the patch, and before 1.0 a breaking change only bumps the minor. Issues: a capitalised user-facing title, a context paragraph, `## Behaviour`, `## Still open`.
- The session hook runs `git` (local, ~20 ms) to tell Claude where issues go and whether a release is due: the one subprocess it allows itself.
- Issue and release proposals are instructions in the session context, not hooks on every message: Claude judges when something is "not done now" far better than a keyword match.
- Labels are added to a repo only by `labels --fix`, never deleted.
- A broken folder layer (team or local) is still skipped whole, but issues and releases are off where it applies: skipping it alone would bring back the looser rules below it. When its `match` cannot be read, that means everywhere. A broken profile does not close anything: it is the user's own, not a folder's rule.
- The guard covers GitHub and GitLab MCP servers by their name (`github` or `gitlab` in it), not Jira or Linear: `git.issues` is about the repo's issues. An MCP call, `gh -R` or `gh api` names a remote repo, so the rules are those of the folder the session or command is in.
- Doc templates are English only: a translated twin is a personal habit, so it lives in a layer's `templates/`. The audit compares twins only when the resolved templates have them.

- The changelog and tests are caught up in a pass, never enforced per commit: real work has quick, messy fixes, and a gate people bypass with `--no-verify` is worse than none. The commit-msg hook checks the message format only. The pass marks commits made after the last CHANGELOG.md edit: a cheap, honest signal; reading what `## Unreleased` already says is left to Claude.
- A change "has a test" when it touched a test path or added test code (`#[test]`, `func Test`, `it(`…): path alone misses Rust tests written next to the code.

- The setup detects before it asks: one question saved is worth more than a slightly better guess the user can fix later by asking. Detected: code host (remotes of the repo and its siblings), languages (files git tracks; a language needs 3 files or to be the main one), Obsidian vaults (Obsidian's own vault list), experience (plugins installed, projects in `~/.claude/projects`).

## Pitfalls

- A new plugin only loads after restarting Claude Code.
- `claude mcp list` health-checks every server: ~5 s, too slow for the session hook.
- glab has no documented Windows or Linux one-liner: the catalog links to its install page.

## Verified, per OS

| OS | Status |
|---|---|
| macOS | tests, `claude plugin validate`, scan, doctor, plan, session-start, pre-tool run on a real setup |
| Linux | not run yet; Obsidian vault discovery reads `~/.config/obsidian/obsidian.json` (and the Flatpak and Snap copies), not checked on a real Linux |
| Windows | not run yet |

"CI compiles it" only means it compiles.
