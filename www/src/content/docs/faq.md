---
title: FAQ
description: Keeping a game up to date, npm and yarn, Studio, another library, and which agents it works with.
---

## How do I keep my game up to date?

The game's tools and packages, with Renovate: `.github/renovate.json` proposes updates two weeks after each release, and the game's CI checks each one before it merges. A tool's pin also needs its checksums in `mise.lock`, which `.github/workflows/renovate-fixups.yml` adds on Renovate's branches. The tools Baseplate's tooling runs (Rojo, Lune, luau-lsp, r-engine, r-interface, r-object and rbx-merge) are the exception: they stay at the versions the tooling was built for and move with create-baseplate, since its scripts may not work with another version.

The template's agent files (`AGENTS.md`, the skills, the hooks and the agent tools' settings) follow the create-baseplate version in `.baseplate/project.json`'s `version`: Renovate moves it, and `create-baseplate sync` brings them up to that version, keeping your edits (see [keeping the agent files current](/agents/#keeping-the-agent-files-current)). Without Renovate, `pnpm dlx create-baseplate@latest upgrade` does it in one step: it syncs the game to the latest version, then installs and runs the check. A game where Renovate doesn't run hears of a new version anyway: `mise run doctor` warns, and a Claude Code session's agent tells you, once a day (`BASEPLATE_NO_UPDATE_CHECK=1` turns both off). The rest of the template, no: there's no command for it, and once created, the game is yours. Its `.baseplate/project.json` records where it started:

```json
{
	"name": "my-game",
	"version": "0.3.0",
	"language": "luau",
	"start": "starter",
	"addOns": { "places": "single", "managed": "full" }
}
```

To take a later improvement, create a game from the old and the new version (`npm create baseplate@<version> …`), compare the two, and apply what you want. `cli/CHANGELOG.md` in Baseplate's repository says what each release changed.

## Can I use npm or yarn?

To create a game, yes: `npm create baseplate@latest my-game` is how these docs create one. Inside the game, no. It's built on pnpm: the kit's own packages are in `.baseplate/tooling` with a `pnpm-lock.yaml` and a `pnpm-workspace.yaml` of their own, a roblox-ts game's packages have its own pair (the two-week rule, the overrides and the hoisted layout roblox-ts needs), and the tasks run pnpm. npm or yarn would ignore all of that and install versions the lockfile doesn't name. A Luau game has no `package.json` at all. mise installs the pinned pnpm, so there's nothing to set up, and the agents' guard blocks npm, yarn and npx, saying to use pnpm.

## Can I use Rokit, Aftman or Foreman?

Baseplate's tools come from mise, in both languages: it also brings Node and pnpm, which the hooks and the check run on, runs the tasks (`mise run check`), and locks each tool's download with checksums for Linux, macOS and Windows in `mise.lock`. Rokit installs only the tools, without a lock. A project that already uses one keeps its file: [`create-baseplate adopt`](/cli/#adding-baseplate-to-an-existing-project) copies its pins into `mise.toml`, and the check fails when the two drift apart. Rokit's shims answer for any tool they know of and fail outside a project that lists it; mise's tools come first in mise's tasks and in a shell where mise is active, and `mise x -- <tool>` runs mise's anywhere.

## Can I add Baseplate to a game I already have?

Yes, to a game that Rojo builds, in Luau or roblox-ts: `npm create baseplate@latest` in its folder asks, then adds the tools, the check and the agent kit and leaves the code as it is (an agent runs `npm create baseplate@latest adopt`, which doesn't ask); steps of the check that fail on the code it had are turned off and named, for you to turn on. See [the CLI](/cli/#adding-baseplate-to-an-existing-project).

## Does it need Roblox Studio?

Not for the loop: `mise run check`, the tests (in r-engine) and the UI pictures (with r-interface) run without it, on Linux, macOS, Windows and in cloud agents. Studio is needed to edit the map and play the game (`mise run dev`), to run the specs in a real engine locally (`mise run test:engine`; CI uses Open Cloud instead), and for text in the UI pictures, which r-interface draws with Studio's fonts. See [the world and Studio](/world-and-studio/).

## Can I use a different library?

Yes, in your code: the starter comes with one set (see [the starter](/add-ons/)), and nothing in the check stops you from swapping Charm for another state library, say. There is no flag for it, and the skills and `AGENTS.md` describe the libraries the game came with, so edit them when you change one.

## Which agents does it work with?

Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI read `AGENTS.md` (Claude Code through `.claude/CLAUDE.md`, Gemini CLI through `.gemini/settings.json`) and the skills in `.agents/skills/`. [How agents work in it](/agents/) says which hooks each one runs. Any other agent that reads `AGENTS.md` and runs shell commands works too: what matters is that it runs `mise run check`.

## Can I use Luau instead of TypeScript?

Yes, and it's the default: the language is the first question the CLI asks, and `--language typescript` makes a roblox-ts game instead. A Luau game has its own template with the tools Luau developers use (Wally, StyLua, Selene, luau-lsp) and the same checks, hooks, tests and skills. See [Luau games](/luau/). A game can't switch languages once created.
