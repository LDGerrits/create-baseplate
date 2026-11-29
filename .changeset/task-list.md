---
"create-baseplate": minor
---

The game's task list is shorter and covers more. `mise tasks` hides the tasks other tasks and CI run (`deps`, `ci`, `publish:build`, and `compile` in a TypeScript game); `mise tasks --hidden` shows them and they run as before. `setup` is gone: `mise run install` does it, and is safe to rerun. New: `mise run render [--focus <instance>]` takes pictures of the built map offline, framed on a model or the whole map, and on the next run says what changed; `mise run studio:show` shows the Studio an agent opened hidden, to watch it work.
