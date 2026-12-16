---
title: Baseplate
description: "The best way to build Roblox games with AI: a new game or the one you have, in Luau or roblox-ts."
# Shown at / by src/pages/index.astro: as a draft, Starlight leaves that route alone, and this stays
# the home page's Markdown copy for agents (/index.md, first in llms.txt).
template: splash
draft: true
hero:
  tagline: "The best way to build Roblox games with AI: a new game or the one you have, in Luau or roblox-ts. One command checks everything, tests and UI run without Studio, the agent plays the game offline, and hooks keep it to the rules."
  actions:
    - text: Get started
      link: /getting-started/
      icon: right-arrow
    - text: How agents work in it
      link: /agents/
      variant: minimal
---

```sh
npm create baseplate@latest my-game
```

Baseplate creates a Roblox game in [Luau](/luau/) or TypeScript ([roblox-ts](https://roblox-ts.com)) that coding agents such as Claude Code, Codex, Cursor, Copilot and Gemini CLI can work on well:

- **One check.** `mise run check` formats, compiles or type-checks, lints, builds the place, starts the game and fails on an error in its first seconds, runs the tests and renders the UI stories, in a few seconds.
- **Tests and UI without Studio.** Tests run in r-engine, an emulated Roblox engine, in a few seconds; UI stories render to pictures offline.
- **The agent plays the game.** `mise run play` runs it offline, its server and one player: the agent presses keys, clicks, runs code on either side and looks at the screen, and every script error comes back. Two minutes of play take a few seconds. Play it yourself with `mise run play --window`, press F8 where something goes wrong, and the agent replays the game to that moment with `mise run play --flag`.
- **Hooks that catch mistakes.** After each file an agent writes, a hook hands back that file's problems; before it ends its turn, the whole check runs. Hooks also block edits to generated files and stop publishing, Studio's Open Cloud tools and code that reaches live data. They're guard rails, not a sandbox: keep the agent's permissions narrow too.
- **The world in files, if you want it.** With full management, Studio edits the map and syncback writes it into `world/`, as models git diffs and merges as text, apart from the code.

Start from a starter game with the recommended stack, or from an empty project with only the agent setup (`--start empty`). A game you already have gets the same setup with `npm create baseplate@latest` in its folder (an agent, without a terminal, runs `npm create baseplate@latest adopt`): a Rojo project in either language, or a Luau place saved from Studio, with its code left as it is. The check records the problems the code has today and fails only on new ones ([adopting](/cli/#adding-baseplate-to-an-existing-project)).

`create-baseplate upgrade` moves a game to the latest release, merging your edits to its agent files and saying what changed; `mise run doc` reads these docs offline, for the game's version, and `mise run doctor` says what's broken in the setup and how to fix it.
