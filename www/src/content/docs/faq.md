---
title: FAQ
description: npm and yarn, Rokit, Rogen, Studio, other libraries, and which agents it works with.
---

## Does it need Roblox Studio?

Not to build and test: the check, the tests, the UI pictures and `mise run play` all run without it. You need Studio to edit the map and to play the game as Roblox runs it. The pictures' text and the character's animations in `mise run play` also come from an installed Studio.

## Which agents does it work with?

Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI, each with the same hooks. Any agent that reads `AGENTS.md` and runs shell commands works too.

## Can I use npm or yarn?

To create a game, yes: these docs use npm. Inside a game it makes, pnpm, which mise installs for you. Its lockfiles and the two-week wait for new versions depend on it, so the agent's guard stops npm and yarn there.

A roblox-ts game you add Baseplate to keeps its own: npm, yarn or bun, whichever its `packageManager` field or lockfile names, or npm when it has neither. The guard then stops the others, and `mise run install` installs with yours. Baseplate's own tooling still uses pnpm.

## Can I use Rokit, Aftman or Foreman?

Baseplate uses mise, which also runs the tasks and locks every download. When you add Baseplate to a game that uses Rokit, Aftman or Foreman, its file stays, and the check fails if the two pin different versions.

## Can I use a different library?

Yes. Change your code, and update `AGENTS.md` and the skills that mention the old one, so your agent knows.

## Can I lay out my code differently?

Yes. The tools read which folder runs where from `default.project.json`, so move your code and change its mounts. In a roblox-ts game, the `Flamework.addPathsGlob` patterns in the entry scripts have to match the new folders too.

## Can I use Rogen, or another tool that writes the project file?

Yes. For [Rogen](https://rogen-roblox.vercel.app/docs/v2), add `"npm:@ldgerrits/rogen" = "2.0.0"` to `[tools]` in `mise.toml`, and this task, which runs before anything reads the project file:

```toml
[tasks."generate:before"]
run = "rogen write --quiet"
```

Then install it and let it write its config from your project file:

```sh
mise lock && mise install
mise x -- rogen init --yes --no-agent-rules
```

Delete the `rokit.toml` and `release.rogen.json` it also writes: `mise.toml` already pins Rojo, and publishing already leaves out the tests. Set `rojoAlias: "rogen"` in `rbx-forge.config.ts`, so `mise run dev` serves with Rogen and new folders reach Studio as you add them. Last, where `AGENTS.md` says that `default.project.json` is written by hand, say that Rogen writes it from `default.rogen.json`, or your agent edits the wrong file.

## Can a game have scripts of its own in TypeScript?

Yes, run by node from a task of yours, such as `tools/shot.ts`. So that the check knows node's types there, add `tools/tsconfig.json`:

```json
{ "extends": "../.baseplate/tooling/tsconfig.node.json", "include": ["*.ts"] }
```

## Can I switch between Luau and TypeScript?

Not in an existing game. Create a new one in the other language and move your code over.
