---
title: Why Baseplate
description: The idea behind Baseplate, and why it picks each part of its stack.
---

Coding agents write good Roblox code when the project tells them, quickly, whether they got it right. Most Roblox projects can't: tests need Studio, UI can only be seen in Studio, and the map is a binary file. Baseplate sets a game up around that loop.

## What it stands for

- **One command tells the agent if it worked.** `mise run check` runs everything in seconds and says what to fix. Hooks run it for the agent, so it never has to remember.
- **Decisions made for you.** A starter game comes with one set of libraries, already wired in and tested. Someone new to Roblox can't judge them yet; someone who can is free to swap them.
- **Everything pinned.** Every tool and package is locked, and new versions come in only after two weeks, which keeps most hijacked releases out.
- **Tested in the real engine too.** Tests run offline in seconds, and the same tests can run in a real Roblox server, so an emulator gap doesn't slip through.
- **The world can live in files.** The map is saved next to the code, so an agent can read it, and git can diff and merge it.

## The stack

| Part | Why |
| --- | --- |
| [Luau](https://luau.org) or [roblox-ts](https://roblox-ts.com) | Luau for teams that write Luau, with strict types against every instance in the game. TypeScript for its types, which catch many mistakes before the game runs. |
| [Rojo](https://rojo.space) and [rbx-forge](https://github.com/christopher-buss/rbx-forge) | Your code lives in files. Forge opens Studio, syncs the code in and saves Studio's edits back. |
| [r-engine](https://github.com/Anime-Vanguards/r-engine) and [r-interface](https://github.com/Anime-Vanguards/r-interface) | Tests, UI pictures and a playable game without Studio, fast enough to run on every change. |
| [mise](https://mise.jdx.dev) | One file pins every tool and runs the same tasks on Windows, macOS, Linux and in cloud agents. |
| [pnpm](https://pnpm.io) | A strict lockfile and the two-week wait for new versions. |
