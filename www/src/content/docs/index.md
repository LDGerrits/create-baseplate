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
npm create baseplate
```

Baseplate sets up a Roblox game, in Luau or TypeScript, for coding agents such as Claude Code, Codex, Cursor, Copilot and Gemini CLI:

- **One check.** `mise run check` lints, type-checks, runs the tests, renders the UI and starts the game, in seconds.
- **No Studio needed to test.** Tests run in an emulated engine, and UI renders to pictures offline.
- **The agent plays the game.** `mise run play` runs it offline and reports every error. Press F8 while you play, and the agent replays that moment.
- **Hooks keep it on track.** They run the check before the agent finishes, and stop it from publishing or touching live data.

Start from the starter, a few files with its libraries wired in, or from an empty project. For a game you already have, run the same command in its folder ([Add it to your game](/adopt/)).
