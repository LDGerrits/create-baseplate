---
"create-baseplate": minor
---

Games no longer come with Renovate. Each release pins tools and packages tested together, and `mise run upgrade` moves every pin in `mise.toml`, `wally.toml` or `package.json` that you left at Baseplate's version to the new one, keeping the ones you changed and leaving the ones you added. The tools Baseplate's tooling runs, such as Rojo, move with it as before. The workflows now update with the agent files, merged with your own edits, and the update notice shows in every game.
