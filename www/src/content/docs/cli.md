---
title: The CLI
description: Every flag of create-baseplate, and how agents use it.
---

```sh
pnpm create baseplate [dir] [flags]
npm create baseplate@latest [dir] -- [flags]
```

With npm, the flags go after `--`: npm reads flags before it as its own, and the CLI stops with an error when that happens.

| Flag           | What                                                                       |
| -------------- | -------------------------------------------------------------------------- |
| `[dir]`        | The folder to create; its name names the game, made lowercase with dashes (`Coin Rush` → `coin-rush`) unless `--name` is given. Default: `my-game`. |
| `-y, --yes`    | Take the defaults for everything not given, without asking.                |
| `--no-git`     | Don't make the project a git repo.                                         |
| `--no-install` | Don't install the tools and packages (with mise). |
| `--json`       | Print one JSON result on stdout. Implies `--yes`.                          |
| `--name <name>` | The game's name, when the folder's name can't be it. Default: the folder's name. |
| `--agents <list>` | The coding agents to set the game up for, comma-separated: `claude`, `codex`, `cursor`, `copilot`, `gemini`, or `all`. Default: the ones installed on this machine (their commands on the PATH), else all. `AGENTS.md`, the skills and the hooks serve every agent; this picks whose settings the game gets. Recorded in `package.json` as `baseplate.agents`, which `sync` follows. |
| `--language <language>` | `luau` (default): Luau with Wally, StyLua, Selene and luau-lsp; or `typescript`: roblox-ts with Flamework. Asked first; each language has its own questions. |
| `--start <kind>` | `starter` (default): the language's starter game, with its libraries, layers, tests and UI stories; or `empty`: a Rojo project in Rojo's standard layout (`src/server`, `src/client`, `src/shared`) with only the agent kit, the check, hooks, skills and tools, and no libraries, tests or world. Asked after the language. An empty project takes none of the add-on flags below, and `--start empty --ui react` stops with a message. Recorded in `package.json` as `baseplate.start`. |
| `--ui <library>` | UI: `vide` (Luau's default) or `react` (TypeScript's default). |
| `--places <layout>` | `single` (default), or `multi`: a lobby and a game sharing code, each place a folder in `projects/`. |
| `--managed <mode>` | `partial` (default): Rojo manages only the code, and Studio keeps the place and its world, which works with Team Create; or `full`: Rojo manages the whole place, code and world as files, built and published from git. |
| `--state <library>` | Client state: `reflex` (TypeScript's default; with React only), `charm` (Luau's default, and the default with Vide) or `none`. |
| `--data <library>` | Player data: `profilestore` (Luau's default), `lapis` (TypeScript's default) or `none`. |
| `--components <library>` | Components on tagged instances: `flamework` (TypeScript only, its default), `observers` (Luau only, its default), `jecs` or `none`. |
| `--assets <tool>` | Assets: `asphalt`, to upload images and sounds and type their IDs (the default when Rojo manages the whole place), or `none` (the default with `--managed partial`). |
| `-V, --version` | Print the CLI's version. |

In a terminal it asks what no flag answers: the name, the language, whether to start from a starter game or an empty project and, for a starter, the project's shape, then shows the recommended setup to take in one answer or choose part by part, then which coding agents to set up for (the ones installed here picked), and last whether to make a git repo. It doesn't ask about the install, which `--no-install` turns off. Without a terminal, as when an agent or CI runs it, it asks nothing and takes the defaults. The folder may be a fresh clone: `.git`, a license and the OS's own files stay, and a README, `.gitignore` or `.gitattributes` from GitHub is replaced by the template's, with a warning; the first commit goes on top of the clone's. See [add-ons](/add-ons/) for what each library choice adds.

## For agents

`pnpm create baseplate my-game --json` prints one line:

```json
{
	"ok": true,
	"name": "my-game",
	"dir": "/path/to/my-game",
	"language": "luau",
	"start": "starter",
	"git": true,
	"committed": true,
	"checked": true,
	"installed": true,
	"addOns": { "ui": "vide", "places": "single", "managed": "full", "state": "charm", "data": "profilestore", "components": "observers", "assets": "asphalt" },
	"warnings": [],
	"nextSteps": ["cd my-game", "mise run check", "mise run dev"]
}
```

`start` is `starter` or `empty`; an empty project has `"addOns": {}`. `git` says whether the game is a git repo of its own, `committed` whether the first commit is made, and `checked` whether its commit hook ran the game's check on it, which needs the install: with `--no-install` the commit is made unchecked, so run `mise run check` once the next steps are done. With `--no-install` and add-ons that change the packages or bring a tool (the default state and player data add-ons add packages; Asphalt, a default, brings a tool), the commit waits for the next steps, which bring them into `pnpm-lock.yaml` and `mise.lock`: `nextSteps` holds the commit. `warnings` says why git or a step was skipped.

If the first commit fails (its hook runs the game's check), the game stays in its folder, uncommitted, and the CLI exits with 1: the JSON has `"ok": false`, `"created": true`, an `error` with what the hook printed, and `nextSteps` ending in the commit command to run once the check passes.

On any other failure it prints `{ "ok": false, "error": "..." }` and exits with 1, or with 2 when npm kept the flags for itself (put them after `--`).

## An empty project

```sh
pnpm create baseplate my-game --start empty [--language typescript]
```

`--start empty` makes a Rojo project and gives it the agent kit, without the starter game: the check, the commit and edit hooks, the guard, the tasks, and the skills that don't need the starter (`drive-studio`, `edit-world`, `release`, `upgrade`). The code is `src/server`, `src/client` and `src/shared`, which `default.project.json` mounts on `ServerScriptService`, `StarterPlayerScripts` and `ReplicatedStorage`, with a greeting each side prints; Studio keeps the place and its map. It has no libraries (no Wally in a Luau project; no Flamework or React in a roblox-ts one), no tests or UI stories, no Rogen and no Renovate setup, and its `AGENTS.md` says so: where code goes is written from the project file, and the agent is told to ask before adding a framework. The check runs what the project has, and its success line names what it didn't run (`not run: format (no biome.json), test (no specs), ui (no stories)`). It takes none of the add-on flags (but `--managed partial` and `--places single`, which it already is) and asks none of their questions, and its map can't be in files or its game in several places: use the starter for those. Its record in `package.json` has `"start": "empty"` and no `addOns`, and `sync` keeps its agent files current as it does any game's. [The layout](/layout/#an-empty-project) lists what it holds.

## Adding Baseplate to an existing project

```sh
pnpm dlx create-baseplate adopt [dir]               # the tools, the check and the agent setup
pnpm dlx create-baseplate adopt [dir] --tools-only  # the tools and the check alone
```

`adopt` adds Baseplate to a project that Rojo already builds, in Luau or roblox-ts, and leaves its code and layout as they are. A Luau place saved in Studio without a project file becomes one, partially managed: Rojo's syncback writes the scripts (and whatever else is there) of `ServerScriptService`, `ReplicatedStorage`, `ReplicatedFirst` and StarterPlayer's script folders into `src/`, `default.project.json` maps the ones that hold anything, and the place keeps the world, as Studio saved it. Scripts elsewhere (in `Workspace`, `StarterGui`, any other service) stay in the place, and a warning lists them, as Lune reads them from the place; another lists the scripts syncback kept inside a binary `.rbxm`, as it does a model whose children share names, with how to have them as files. That needs Rojo 7.5 or later (syncback), so not with `--no-install` or an older Rojo pinned; two children of the same name straight in a code service stop it, with which to rename. With several places, `--place <file>` names the one in the folder; `package.json` records it as `baseplate.place`. Given a folder that holds a Roblox project (a `*.project.json`, a Rokit, Aftman or Foreman file, `wally.toml`, roblox-ts in `package.json` or a saved place), `create-baseplate` asks whether to add the agent setup, the tools only, or create a new game in another folder; without a terminal it stops and names `adopt`.

It writes:

- `mise.toml`, locked in `mise.lock`: Node for the hooks (and, in a roblox-ts project, pnpm or Bun at the version `packageManager` names, when the project uses one; npm comes with Node, and yarn runs as `corepack yarn`; a roblox-ts project lists `roblox-ts` in its `package.json`, so the check compiles with the project's own version), the pins of `rokit.toml`, `aftman.toml` or `foreman.toml` at the same versions, and Rojo, StyLua, Selene and Wally at the template's versions where the project uses one its manager didn't pin. A pin mise can't take (a GitLab source, a version range) is named in a warning, to pin by hand. The manager's file stays, for whoever uses it, and the check fails when the two pin a tool at different versions.
- The check, `mise run check`: the pin comparison; the place's build from the project file, after `rbxtsc` compiles (and type-checks) the TypeScript in a roblox-ts project; then the linters the project configures, over its own code: StyLua and Selene over the folders and Luau files the project file maps, or ESLint and Prettier over `src/`. A warning says when there's nothing to lint, and when ESLint can't read the project's config (ESLint 9 and later read only `eslint.config.*`), in which case the check leaves ESLint out. Its steps are a list in `mise.toml`, for the project's own tests and type check. It is less than a created game's check, and adopt says so: it doesn't type-check Luau with luau-lsp, run tests, or run on each commit.
- With the agent setup: `AGENTS.md`, written from what the project's files say, for the team to grow; the stop hook that runs the check, and the guard, which stops publishing (`rojo upload`, a `publish` task), Studio's Open Cloud tools, editing scripts in Studio and reading `.env`; in a roblox-ts project, edits to `out/` and `include/`, which `rbxtsc` writes; and `mise run install`, which installs the packages (with the project's package manager, and Wally) and registers Roblox Studio's MCP server with each agent tool found.
- `/build/` in `.gitignore`, and `baseplate` in `package.json` (made when there is none, and given the folder's name when it has no `name`, which names the project): the version and `"adopted": "agents"` or `"tools"`.

A file the project has already, such as its own `AGENTS.md` or `.claude/settings.json`, stays, with Baseplate's version beside it as `<file>.baseplate-new` to merge by hand. `sync` keeps the agent setup current as it does a created game's. A project given the tools alone takes the agent setup with a second `adopt`, its `mise.toml` gaining the setup beside it. It doesn't yet take a project with a `mise.toml` of its own, or a roblox-ts project without a project file; it says so and writes nothing, and a new game in another folder is the way for those. `--json` prints `{ "ok": true, "added": [...], "clashes": [...], "imported": "rokit.toml", "nextSteps": [...] }`, and for a place also `"place"`, the `"services"` mapped and the scripts left `"outside"` them. When making the project from a place fails, it exits with 1 and says so; Baseplate's files are in place, and running `adopt` again picks up from there.

## Updating a game's agent files

```sh
pnpm dlx create-baseplate@<version> sync          # in the game's folder
pnpm dlx create-baseplate@<version> sync --check  # change nothing; exit 1 if anything would change
```

`sync` brings a game's agent files (`AGENTS.md`, skills, hooks and the agent tools' settings) up to that version's template, for the add-ons in `package.json`'s `baseplate.addOns` (an empty project has none), and keeps the game's own edits. It exits with 1 when an edit clashes with the template's change, leaving the template's version beside the file as `<file>.baseplate-new`. A starter game normally doesn't need it run by hand: Renovate moves `baseplate.version` and the game's workflow runs the sync. An empty project has no Renovate setup, so it stays on its version until you move it: change that version in `package.json` and run `mise run install`, which runs `sync` (an agent does this too: its guard blocks `pnpm dlx`). See [keeping the agent files current](/agents/#keeping-the-agent-files-current).

## Reading the docs offline

```sh
pnpm dlx create-baseplate@<version> doc            # list the topics
pnpm dlx create-baseplate@<version> doc testing    # print one page as Markdown
pnpm dlx create-baseplate@<version> doc --json     # { "ok": true, "topics": [...] } or { "ok": true, "topic", "text" }
```

`doc` prints the pages of this site as that version ships them, so an agent reads the docs for the version a game came from. In a game, `mise run doc <topic>` prints the copy the CLI keeps in `.baseplate/docs` when it creates the game and on each sync, so it works offline; a game without that copy runs `doc` at the version `package.json`'s `baseplate.version` pins. An unknown topic exits with 1 and names the closest one. To create a game in a folder named `doc`, write `./doc`.

## Checking a machine and a game

```sh
pnpm dlx create-baseplate doctor           # one line per check, a fix under each problem
pnpm dlx create-baseplate doctor --json    # { "ok": true, "checks": [{ "id", "status", "message", "fix" }] }
mise run doctor                            # in a game, for the game alone
```

`doctor` is for when something doesn't work, and before creating a game. On any machine it checks Node against the CLI's `engines`, the platform, git and its name and email, mise (and whether it is installed in a folder this terminal doesn't search yet), the coding agents it finds, and Roblox Studio with Rojo's plugin (on Windows, macOS, and under WSL the Windows one). In a game it also runs the game's own `mise run doctor`: whether mise trusts the folder, the pinned tools and packages are installed, the generated files are there, the commit hook and rbx-merge's git driver are set up, `.env` has all the keys of a task that has some of them (it names the task, and never prints a value), and Studio's MCP server is registered with the agent tools the game was made for. For a missing piece the fix is usually `mise install` or `mise run install`.

Each check is `ok`, `warn` or `fail`. It exits with 1 only when a check fails. A game made before `doctor` has no `mise run doctor` until `create-baseplate sync` brings its tooling up to date. To create a game in a folder named `doctor`, write `./doctor`.
