---
"create-baseplate": minor
---

A fully managed game stores its world as `.rbxm` files, one `Model` per area or asset, as Rojo and Roblox's fully managed guide do, instead of one `.model.json` per instance. [rbx-merge](https://github.com/kennethloeffler/rbx-merge) is a pinned tool: `mise run install` sets up each clone so `git diff` shows a changed `.rbxm` as text and `git merge` combines edits to different instances, and `rbx-merge textconv <file>` prints one. Syncback no longer forces `.model.json` (`ROJO_SYNCBACK_DEBUG` is gone from `mise.toml`), and the template's own world, the components add-ons' `Spinner` included, is `.rbxm`. The `edit-world` skill and the docs say how to read, review and merge them.

The README walks through changing the world (build in Studio, `mise run sync`, review with `git diff`, merge), and through publishing a branch to a test place of your own with `mise run publish`. It lists `mise tasks` first among the commands.
