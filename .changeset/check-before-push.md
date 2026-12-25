---
"create-baseplate": minor
---

**`git push` runs the whole check first** (`mise run check --all`), on exactly what is pushed. While you work on a TypeScript game, `mise run check` and the hooks at the end of a turn and on a commit now run only the specs that import something that changed, however far, so a check of a big game takes seconds and the push catches the rest. A push waits for nothing when the whole check passed on that commit before, in any worktree, or when it brings only Markdown, a tag or a deleted branch. A Luau game's check always runs every spec, so its pushes seldom wait.

You can skip it with `git push --no-verify`; agents can't. Git LFS's own push hook still runs.
