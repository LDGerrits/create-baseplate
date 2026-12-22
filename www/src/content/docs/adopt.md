---
title: Add it to your game
description: Give a game you already have the check, the hooks and the agent setup, without changing its code.
---

Run the same command in your game's folder:

```sh
npm create baseplate
```

It finds the project and asks whether to add the agent setup, only the tools, or create a new game somewhere else. Your code and folders stay as they are.

It works with a game Rojo builds, in Luau or roblox-ts, and with a Luau place saved from Studio. For a place, it first writes the scripts out as files and keeps the map in Studio.

## What you get

- The check, with the steps your project can use. It says which it skipped and why.
- The hooks and the guard, for the agents you pick.
- The skills that fit your project, and an `AGENTS.md` written from your project's own layout.
- `mise.toml` with the tools pinned. A Rokit, Aftman or Foreman file stays, and the check fails if the two disagree.

If a file such as `AGENTS.md` is already there, yours stays and Baseplate's goes beside it as `AGENTS.md.baseplate-new`, for you to merge.

## Problems your code already has

Code written before the check will often fail parts of it. So after installing, it runs the check once and records what fails in `.baseplate/project.json`:

- **Problems in a file are counted.** The step stays on, and fails only when a file gets more problems than it had, or a new file has any. New code is checked from day one.
- **A step that can't be counted per file is turned off,** such as failing tests. Fix what it reports and delete its line to turn it on.

Fixing old problems never fails anything; lower the count when you do. Agents can't raise a count or turn a step off. `mise run doctor` lists what's recorded.

## For agents

Without a terminal, the command stops instead of asking. An agent runs `npx create-baseplate adopt` to add the setup, or `npx create-baseplate adopt --tools-only` for the tools alone. [The CLI](/cli/) lists its other flags. If the install or the check fails, it exits with 1 and says what failed; Baseplate's files stay, and with `--json` the result has `"adopted": true`. After a failed install, running it again finishes the job.
