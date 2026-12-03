---
"create-baseplate": minor
---

Creating a game asks less and does more:

- Luau is the default language, with Vide for UI; `--language typescript` makes a roblox-ts game, with React. A Luau game can take react-lua (`--ui react`) and Reflex.
- The first question is the game's name (`Coin Rush` becomes `coin-rush`); in an empty folder it offers to create the game there. The prompt shows a recommended setup you can take in one answer or choose part by part, and asks which coding agents to set the game up for (`--agents`), picking the installed ones.
- `--start empty` makes a plain Rojo project with the agent kit and none of the starter game.
- A starter's code is in Rojo's standard folders by default (`src/server`, `src/client`, `src/shared`, with a `default.project.json` you edit); `--layout rogen` keeps each feature's sides together and lets Rogen place them.
- A game is partially managed by default: Studio keeps the place and its world, files hold the code. `--managed full` keeps the world in files as `.rbxm` models that git diffs and merges as text (rbx-merge), with Asphalt for assets.
- `--components` offers Observers (Luau's default) or Jecs in a Luau game, and Flamework Components or Jecs in a TypeScript game, which has none by default.
- Baseplate supports Linux on x64 (and WSL), macOS on Apple silicon and Windows on x64, and refuses other platforms up front. Without mise the prompt offers to install it; without a git identity the game is created but not committed, and the next steps say how to finish. A failed download is retried. A command typed wrong suggests the right one instead of creating a game of that name, and `--json` says whether the first commit's check ran.
