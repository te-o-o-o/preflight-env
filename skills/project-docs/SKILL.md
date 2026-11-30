---
name: project-docs
description: Create or update a project's documentation from the user's templates - README.md + README.fr.md, docs/notes.md + docs/notes.fr.md, CHANGELOG.md, CLAUDE.md, LICENSE. Use when starting a new project, writing or updating a README, notes, changelog or project CLAUDE.md, or preparing a release.
---

# project-docs

Templates: `node <this skill's base directory>/../../bin/preflight.mjs config templates` lists the ones in use for this folder (each from the layer that wins: tool defaults, profile, team or local). The project mirrors that tree.

## New file
1. Copy the template, fill `{{name}}`, `{{pitch}}`, `{{version}}`, `{{stack}}`, `{{os}}`, `{{year}}`, `{{author}}` (`preflight config author`), `{{date}}` from the repo itself (manifest, go.mod, Cargo.toml, git log). Ask only for what the repo cannot tell (usually the pitch).
2. Keep every `## ` heading of the template: the audit requires them. Replace HTML comments with real content or leave them when it is not known yet. Never invent features, numbers or OS support.
3. Write the `.fr.md` twin in the same pass, same sections in the same order.

## Update
- Any change to a doc lands in its twin in the same change.
- CHANGELOG: user-facing lines under `## Unreleased` (`### Added / Changed / Fixed`); at release it becomes `## X.Y.Z (YYYY-MM-DD)`.
- docs/notes: decisions, pitfalls, and "Verified, per OS" only for what actually ran on that OS.

## Check
`node <this skill's base directory>/../../bin/preflight.mjs audit .` must pass for the files touched.
