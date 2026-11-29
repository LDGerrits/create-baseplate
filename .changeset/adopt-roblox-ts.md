---
"create-baseplate": minor
---

`create-baseplate adopt` takes roblox-ts projects too: its check compiles with `rbxtsc` before building, lints with the project's own ESLint and Prettier (ESLint only when it can read the project's config), and `mise run install` installs the packages with the project's package manager. The guard stops edits to `out/` and `include/`, which `rbxtsc` writes.
