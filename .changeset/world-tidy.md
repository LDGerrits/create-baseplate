---
"create-baseplate": patch
---

A sync writes a value set in Studio as it was typed (`0.6`, not `0.6000000238418579`), and drops the `SerializedOverrides`, `ExplorerIconContent` and repeated `TimeOfDay` that syncback left in `world/`'s project files, so a world diff shows only what changed. The spinner's end-to-end test no longer breaks when the spinner moves, `mise run feature --component` says its placeholder rule is a kill brick, and the Observers add-on points to the right folder for its docs.
