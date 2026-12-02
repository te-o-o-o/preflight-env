---
name: release
description: Propose and cut a release - next version from the Conventional Commits since the last tag, changelog draft, then the project's release flow (bump, date the CHANGELOG, release commit, tag, push) with the user's yes at each outward step. Use when the user asks to release, tag, publish or bump a version, or when a finished piece of work is committed and the session context says a release is due.
---

# release

CLI: `node <this skill's base directory>/../../bin/preflight.mjs`, called `preflight` below.

1. `preflight release` (in the repo). If it notes that releases are off for this repository, only go on because the user asked. It prints the last tag, the commits since, the next version with its bump, a changelog draft, a warning when the CHANGELOG has a dated version that was never tagged, and the commits that are not Conventional Commits.
2. Before anything else, the changelog pass (changelog skill) when `preflight changelog` shows commits after the last CHANGELOG edit: the release notes come from it.
3. Nothing to release → say so in one line and stop. Untagged CHANGELOG version → raise it first: find the commit that dated it (`git log --oneline -- CHANGELOG.md`) and offer to tag that one before anything else.
4. Show a short summary: current version → proposed version, and why (e.g. "2 feat, 1 fix").
5. AskUserQuestion, one question: the version. Options: the proposed bump marked "(Recommended)", the other sensible bumps with the version each gives, and "Not now". Before 1.0, a breaking change proposes a minor; offer 1.0.0 only if the user hints the project is stable.
6. Follow the project's release flow when its CLAUDE.md describes one (it usually does: "Release: bump ... → date the CHANGELOG → `chore: release X.Y.Z` → tag"). Otherwise:
   - bump the version where the project keeps it (Cargo.toml `[workspace.package]`, package.json, plugin.json, a VERSION constant, README badges): grep for the old version, change only real version fields;
   - CHANGELOG: turn `## Unreleased` into `## X.Y.Z (YYYY-MM-DD)` with today's date, or add the section; merge the draft with what is already written, in the user's words (user-visible results, not commit subjects copied blindly); its translated twin too when there is one;
   - run the tests;
   - one commit `chore: release X.Y.Z`;
   - annotated tag: `git tag -a vX.Y.Z -m "vX.Y.Z"` (the tag format comes from `preflight git-config`).
7. Pushing publishes (the release workflow usually builds on the tag): ask before `git push && git push --tags`, as its own question. After the push, if a release workflow exists, offer to watch it (`gh run watch` / `glab ci status`).
