---
"create-baseplate": minor
---

`mise run test` and the check's boot step run r-engine with physics on, as `mise run play` does, so a part that falls or a touch that fires in play does in the tests too. `mise run test --engine-specs` runs the engine specs offline, each alone, and says which pass in r-engine now. `create-baseplate upgrade` prints what changed since the game's version and runs it after the check, and the `upgrade` skill turns "update Baseplate" into the whole path: upgrade, fix what the check flags, and suggest that engine specs which now pass offline become plain specs. The example engine spec tests pathfinding, which r-engine doesn't emulate, instead of a touch and a death, which it does.
