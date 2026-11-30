# Commit messages

Conventional Commits, on **one line**: no body, no trailer. Never add `Co-Authored-By` or any other trailer.

```
type(scope): subject
```

- **type**: `feat` (a user can do something new), `fix` (something broken works again), `perf`, `refactor`, `docs`, `test`, `style`, `chore`, `ci`. Add `!` after the type or scope for a breaking change.
- **scope**: the part of the project the commit touches, from the project's `CLAUDE.md` list. No scope when nothing fits. A change that matters on one system only takes that system: `fix(macos): …`.
- **subject**: lowercase, imperative, describes the result for the user, not the code.
- One change per commit. Releases are `chore: release X.Y.Z`.

Good:

```
feat(preview): highlight what will be masked on paste
fix(macos): give the focus back after a copy without auto-paste
docs: explain the default commit format
chore: release 0.7.0
```

Not this:

```
Update README.md                  no type
feat: Added new feature.          not imperative, capitalised, says nothing
fix(gmail): handle quota          then a body or a Co-Authored-By line
```

The why goes in code comments or the project notes, not in the commit.
