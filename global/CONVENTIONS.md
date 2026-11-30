# My projects: conventions

Distilled from automaty.cell (Go), SuperPebble (Rust + Tauri + React) and
copycopy (Rust + iced). Apply to every new project unless it says otherwise.
Project-specific traps belong in that project's own `CLAUDE.md`, not here.

## Profile

- Small open-source tools for developers and creatives, built solo.
- Cross-platform: macOS, Linux and Windows are all targets.
- Repo: `github.com/te-o-o-o/<name>`. Author: `te-o-o-o`. Licence: MIT (`LICENSE` at the root, `Copyright (c) <year> Théo DELMAS`).

## Stack, by kind of project

| Kind | Stack |
|---|---|
| CLI, generator, server, MCP tool | Go, stdlib only, one `main` package, one static binary. Web UI as an embedded `index.html` served by the same binary (`-serve`), MCP over stdio (`-mcp`). |
| Desktop app with a rich UI | Rust workspace + Tauri 2 + React + TypeScript (strict, `noUnusedLocals`) + Vite. |
| Native desktop app, light UI | Rust workspace + iced. |

Ask before picking a stack outside this table.

## Architecture

- **The core never knows about the UI.** Logic lives in a library crate/package that compiles and is tested without the UI; the UI is a thin shell on top.
  - Rust: `crates/<name>` (lib + CLI) and `src-tauri/` or `crates/app`; OS-specific code in its own crate (`platform`, one backend per OS) when there is any.
  - The core also ships as a standalone CLI when that makes sense (`scan`, `doctor`, `--json`, meaningful exit codes).
- The same options feed every front end (CLI flags, web query params, MCP tool args): one struct, one parser.
- Few dependencies, each one justified by a comment where it is declared (why this crate, why these features).
- One version number: `[workspace.package]` in the root `Cargo.toml` (or the README badge / tag for Go).
- A demo or fixture mode so the UI can be worked on without the real environment (`--demo`, `npm run fixture`).

## Code

- English everywhere: code, comments, identifiers, logs, commits, docs.
- Comments explain decisions and traps, never syntax.
- Rust: `cargo fmt` (SuperPebble uses `max_width = 140`), `clippy --all-targets -- -D warnings` clean, release profile tuned (`lto = "thin"`, `codegen-units = 1`, `strip = true`).
- Go: `go vet` clean, no third-party modules.
- UI text goes through an i18n layer: English by default, French included, following the system language until the user picks one.
- Regular cleanup passes: delete dead code, unused deps and unused CSS instead of keeping them "for later".

## Safety and honesty

- Read-only by default. Before any write to user files, take a snapshot so it can be undone.
- Secrets are never captured, logged or displayed: mask them everywhere.
- Never execute user-provided commands just to inspect them.
- Never claim something works on an OS where it has not actually run. Track what is verified, per OS, in `docs/notes.md`. "CI compiles it" only means it compiles.
- Prefer a small diagnostic tool (`examples/`, a CLI subcommand) that checks a claim over asserting it.

## Tests

- Rust: tests in `crates/*/tests/` with on-disk fixtures, plus unit tests where useful; the suite must pass on all three OSes.
- Go: `*_test.go` next to each file.
- Run them before every commit.

## Commits

- Conventional Commits, **one line, no body, no trailer**.
- Types: `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `style`, `chore`, `ci`.
- A scope names the part of the project a commit touches: `feat(lang): recognise kotlin and swift`. A change that matters on one system only takes that system: `fix(macos): reclaim a dead IPC socket`. Each project fixes its list of scopes in its own `CLAUDE.md`, so one area never ends up under three names. No scope when nothing fits, and none on `chore: release X.Y.Z`.
- Lowercase imperative subject that describes the user-visible result: `feat(pebble): show the context budget from claude code`.
- Small, frequent commits: one change per commit.
- The *why* goes in code comments or `docs/notes.md`, not in the commit.
- Releases: `chore: release X.Y.Z`.

## Docs

Every document has a French twin kept in sync: `README.md` + `README.fr.md`, `docs/notes.md` + `docs/notes.fr.md`.

- **README.md** stays short, with this layout:
  ```html
  <h1 align="center">name</h1>
  <p align="center">one-line pitch, a bit of humour welcome</p>
  <p align="center"><sub>vX.Y.Z · stack · macOS, Linux, Windows · MIT</sub></p>
  <p align="center"><a href="#features">Features</a> · <a href="#install">Install</a> · … · <a href="README.fr.md">Français</a></p>
  <!-- screenshot(s) or GIFs in docs/, centred, with real alt text -->
  ```
  Then: Features (bold lead-ins), Install (release downloads first, unsigned-binary workaround, then from source), Usage / Command line, Development, License.
- **docs/notes.md**: decisions, dead ends, pitfalls, what is verified on which OS.
- **OPTIONS.md** (CLI-heavy tools): every option in one sentence.
- **CHANGELOG.md**: `## X.Y.Z (YYYY-MM-DD)` with `### Added / Changed / Fixed`, written for users.
- Images for the README live in `docs/`.

## CI and releases (GitHub Actions)

- `ci.yml` (Rust) or `test.yml` (Go), on push and PR:
  - matrix `ubuntu-22.04`, `windows-latest`, `macos-15`, `fail-fast: false`;
  - Rust: `cargo fmt --check` (once, on Linux), `clippy -D warnings`, `cargo test --workspace`, cargo cache; UI type-check and build on Linux;
  - Go: `go vet ./...`, `go test ./...`.
- `release.yml`, on tag `v*`:
  - check that the tag matches the version, fail otherwise;
  - build on each OS (Go: cross-compile `darwin/arm64 darwin/amd64 linux/amd64 linux/arm64 windows/amd64` with `CGO_ENABLED=0 -trimpath -ldflags=-s`);
  - stable artifact names: `<name>-<os>-<arch>[.ext]`; macOS universal for apps; Linux AppImage + `.deb` built on `ubuntu-22.04` for glibc reach; Windows installer + portable zip;
  - `gh release create` with notes that explain the unsigned binaries (SmartScreen "Run anyway", `xattr -d com.apple.quarantine`).
- Latest major versions of actions (`checkout@v5`, Node 24).
- Release flow: bump version → date the CHANGELOG → `chore: release X.Y.Z` → `git tag vX.Y.Z && git push --tags`.

## Each new project gets

`README.md`, `README.fr.md`, `LICENSE` (MIT), `.gitignore` (build output, generated files), the CI and release workflows, `docs/` for screenshots and notes, and a project `CLAUDE.md` with: the layout table (crate → role → rule), the exact commands, and the traps that cost real debugging time.
