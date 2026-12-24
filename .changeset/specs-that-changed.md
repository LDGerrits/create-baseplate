---
"create-baseplate": minor
---

While you work on a TypeScript game, `mise run check` and the hooks at the end of a turn and on a commit run only the specs that import something that changed, however far. **A new hook on `git push` runs the check in full first**, on exactly what is pushed and with every spec, unless it passed on that already in this worktree or another. So nothing depends on GitHub Actions: CI is a second opinion. In a game with 81 spec files, the check after a change to one screen takes 6 seconds, and a push 25, or a third of a second when there is nothing new to check. Tags and deleted branches aren't held up, and Git LFS's own push hook still runs.

CI no longer checks a pull request that only changes Markdown, and the docs say how to publish when a private repository has used up its Actions minutes.
