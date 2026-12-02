---
name: changelog
description: The changelog pass - bring CHANGELOG.md's "## Unreleased" up to date with the user-facing commits (feat, fix, perf, breaking) since the last tag, written for users, its translated twin included when there is one, and suggest tests for fixes that have none. Never blocks work. Use when the user asks to update or check the changelog, before a release, or when doctor or the session context says user-facing commits came after the last CHANGELOG edit.
---

# changelog

CLI: `node <this skill's base directory>/../../bin/preflight.mjs`, called `preflight` below.

The pass is how the changelog stays serious without slowing work down: commits stay quick and messy when they need to, the pass catches up later. Never turn it into a rule on every commit.

1. `preflight changelog` (in the repo). It prints the current `## Unreleased` text and every user-facing commit since the last tag: ✗ when it came after the last CHANGELOG edit (probably missing), ✓ before; and whether it touched tests.
2. Compare the commits with what `## Unreleased` already says. A ✓ commit can still be missing and a ✗ one can already be covered: read, do not trust the marks blindly. Look at a commit's diff (`git show <hash>`) when its subject does not say what changed for the user.
3. Draft the missing lines under `### Added`, `### Changed`, `### Fixed` (the `changelog` section of each commit type from `preflight git-config`), in the project's existing voice:
   - what a user can now do or no longer suffers, not what the code does;
   - several commits about one thing make one line; internal-only commits (a refactor behind a `fix`, a fix of a fix not yet released) make none;
   - create `## Unreleased` at the top when it is missing.
4. Show the proposed lines (AskUserQuestion with the text in the preview: "Write them (Recommended)", "Edit first", "Skip"). Write them, and the same lines in its translated twin (`CHANGELOG.fr.md`…) when there is one.
5. Tests, as a suggestion only: list the fixes marked `tests: none` in one line ("3 fixes have no regression test: want me to write them?"). If yes, write tests named after the behaviour, that would fail without the fix, run the project's tests, and commit them separately (`test: …`).
6. One commit for the changelog: `docs: update the changelog`. Ask before committing if the working tree has other changes.
