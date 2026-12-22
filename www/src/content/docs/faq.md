---
title: FAQ
description: npm and yarn, Rokit, Studio, other libraries, and which agents it works with.
---

## Does it need Roblox Studio?

Not to build and test: the check, the tests, the UI pictures and `mise run play` all run without it. You need Studio to edit the map, to play the game yourself in Studio, and for text in the pictures.

## Which agents does it work with?

Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI, each with the same hooks. Any agent that reads `AGENTS.md` and runs shell commands works too.

## Can I use npm or yarn?

To create a game, yes: these docs use npm. Inside a game it makes, pnpm, which mise installs for you. Its lockfiles and the two-week wait for new versions depend on it, so the agent's guard stops npm and yarn there.

A roblox-ts game you add Baseplate to keeps its own: npm, yarn or bun, whichever its `packageManager` field or lockfile names, or npm when it has neither. The guard then stops the others, and `mise run install` installs with yours. Baseplate's own tooling still uses pnpm.

## Can I use Rokit, Aftman or Foreman?

Baseplate uses mise, which also runs the tasks and locks every download. When you add Baseplate to a game that uses Rokit, Aftman or Foreman, its file stays, and the check fails if the two pin different versions.

## Can I use a different library?

Yes. Change your code, and update `AGENTS.md` and the skills that mention the old one, so your agent knows.

## Can I switch between Luau and TypeScript?

Not in an existing game. Create a new one in the other language and move your code over.
