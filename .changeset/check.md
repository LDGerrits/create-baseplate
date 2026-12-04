---
"create-baseplate": minor
---

The check catches more, faster:

- Its rules come in three tiers: safety rules always run, stack rules run for the libraries the game uses (a client remote without a rate limit or validators, in Remo or Flamework), and convention rules (layers, naming, start by name in roblox-ts, a spec per service, a story per component, an end-to-end test per feature with client remotes) are turned on or off in `.baseplate/project.json`'s `rules`. A starter has the last three off until it turns them on, the check names what is off, and the guard won't let an agent turn a rule off.
- It enforces what `AGENTS.md` only asked: file names, a reason after each lint disable or `:: any`, the Roblox API for a JavaScript global, saving player data by hand, and scripts or `require(<asset id>)` in the world.
- It checks the place too: a part built twice, one that falls at start, and, in a game that publishes from files, the release place.
- It lints the workflows with actionlint, checks the Luau a TypeScript game keeps, follows a hand-written project file, works outside git and in worktrees, and takes a few seconds on a default game.
