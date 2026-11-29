---
"create-baseplate": minor
---

`mise run sync` ends with what changed in each world file since the last commit (instances added and removed, by class; values changed) and a map check of the saved place, and `mise run check` fails on the same problems: a part or model built twice in the same place, a part that falls when the game starts (not anchored, nor welded to an anchored part; the attribute `Physics` = `true` allows one), and a part below the height Roblox deletes parts at. A sync refuses, before Rojo does, when names repeat in a world folder, and says to rename or delete the extras. Its errors print as plain messages instead of forge's JSON.
