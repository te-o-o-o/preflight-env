---
name: issue
description: Open a GitHub or GitLab issue from the conversation (gh or glab) with the user's issue format and default labels (bug, enhancement, documentation, question, plus the profile's own), check for duplicates first, and close issues a commit implements. Use when the user mentions a bug, an idea or a task that will not be done now, asks to open, file, track or close an issue, or right after a commit that implements an open issue.
---

# issue

CLI: `node <this skill's base directory>/../../bin/preflight.mjs`, called `preflight` below. `preflight git-config` gives the resolved git settings (labels, `issues` on or off for this folder) and the paths of the issue templates (`issues/<kind>.md`) from the layer that wins.

## When to offer
Never when `git.issues` is false for this folder (the session context says so).
Offer in one line, never more: "Je l'ouvre en issue ?" style, in the user's language. Offer when something is noticed but not done now (a bug seen on the way, an idea for later, a known limit). Do not offer for what is being fixed in this session, and do not offer twice for the same thing.

## Open one
1. Tracker from the `origin` remote: GitHub → `gh`, GitLab → `glab`. Neither, or the CLI missing → say so and suggest `/preflight`.
2. Duplicates: `gh issue list --state all --search "<keywords>"` / `glab issue list --all --search "<keywords>"`. A close match → show it and ask whether to comment on it instead.
3. Draft from the conversation, nothing invented:
   - title: one sentence, capitalised, the user-visible problem or result (not "fix X in file.go");
   - body: the template file for its kind from `git-config` (`issues/bug.md`, `issues/enhancement.md`, or another kind a layer added), filled with what was actually said; leave a section out rather than fill it with guesses;
   - labels: exactly one kind label (`bug`, `enhancement`, `documentation` or `question`), plus the profile's labels that clearly apply (an OS label only when one OS is affected, `ci` for workflows and packaging…).
4. AskUserQuestion: show title, labels and the body in the question's preview; options "Create (Recommended)", "Edit first", "Skip".
5. Labels missing on the repo → `preflight labels --fix` first (it only creates the configured labels, never deletes).
6. Create: `gh issue create --title "…" --body-file - --label a --label b` (body on stdin) / `glab issue create --title "…" --description-file - --label a,b`. Give the URL back.

## Close one
After a commit that implements an open issue (matching title, or the user says so): offer to close it with a comment naming the commit: `gh issue close <n> --comment "Done in <sha>: <subject>"` / `glab issue close <n>` after `glab issue note <n> -m "…"`. Commits stay one line: no "Closes #n" body.
