---
"create-baseplate": patch
---

`mise run check` in a TypeScript game no longer looks again at what can't have changed. A file that passed ESLint and the editor's type check, and a UI story that ran clean, are left out until the file, something it imports, however far, or the game's setup changes; its last line says how many files were looked at. Worktrees of one repository share what passed. CI and `mise run check --all` still look at everything. In a game of 730 files, linting after a change to one screen takes 7 seconds of processor time where it took 38.
