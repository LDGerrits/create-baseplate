---
"create-baseplate": minor
---

A starter's libraries (the UI, client state and player data) are now the template's own code rather than add-ons applied over it, so `--ui`, `--state` and `--data` are gone, `.baseplate/project.json`'s `addOns` records only `places` and `managed`, and a new game's lockfiles already list its packages, so creating one without installing commits it at once.
