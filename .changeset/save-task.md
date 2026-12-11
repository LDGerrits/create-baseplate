---
"create-baseplate": minor
---

`mise run sync`, which writes Studio's edits into `world/`, is now `mise run save`, so it is no longer mistaken for `create-baseplate sync`, which updates the tooling. The docs and skills also drop the `--` before a task's flags: `mise run add --data lapis`, `mise run test -t shop`. Only `--help` still needs it (`mise run ui -- --help`), since mise answers that itself.
