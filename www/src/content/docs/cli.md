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
| `[dir]`        | The folder to create; its name names the game, made lowercase with dashes (`Coin Rush` → `coin-rush`) unless `--name` is given. Default: `my-game`. A folder that already has files in it is refused, and the message gives the command that creates the game in a new folder inside it (`create-baseplate <dir>/<name>`); at a terminal it asks instead. |
| `-y, --yes`    | Take the defaults for everything not given, without asking.                |
| `--no-git`     | Don't make the project a git repo.                                         |
| `--no-install` | Don't install the tools and packages (with mise). |
| `--json`       | Print one JSON result on stdout. Implies `--yes`.                          |
| `--name <name>` | The game's name, when the folder's name can't be it. Default: the folder's name. |
| `--agents <list>` | The coding agents to set the game up for, comma-separated: `claude`, `codex`, `cursor`, `copilot`, `gemini`, or `all`. Default: the ones installed on this machine (their commands on the PATH), else all. `AGENTS.md`, the skills and the hooks serve every agent; this picks whose settings the game gets. Recorded in `.baseplate/project.json` as `agents`, which `sync` follows. |
| `--language <language>` | `luau` (default): Luau with Wally, StyLua, Selene and luau-lsp; or `typescript`: roblox-ts with Flamework. Asked first; each language has its own questions. |
| `--start <kind>` | `starter` (default): the language's starter game, with its libraries, tests and UI stories; or `empty`: a Rojo project in Rojo's standard layout (`src/server`, `src/client`, `src/shared`) with only the agent kit, the check, hooks, skills and tools, and no libraries, tests or world. Asked after the language. An empty project takes none of the add-on flags below, and `--start empty --ui react` stops with a message. Recorded in `.baseplate/project.json` as `start`. |
| `--ui <library>` | UI: `vide` (Luau's default) or `react` (TypeScript's default). |
| `--places <layout>` | `single` (default), or `multi`: a lobby and a game sharing code, each place a folder in `projects/`. |
| `--managed <mode>` | `full` (default): Rojo manages the whole place, code and world as files, built and published from git, so an agent can build and playtest the real map; or `partial`: Rojo manages only the code, and Studio keeps the place and its world, which works with Team Create. The prompt doesn't ask it. |
| `--state <library>` | Client state: `reflex` (TypeScript's default; with React only), `charm` (Luau's default, and the default with Vide) or `none`. |
| `--data <library>` | Player data: `profilestore` (Luau's default), `lapis` (TypeScript's default) or `none`. |
| `--components <library>` | Components on tagged instances: `flamework` (TypeScript only), `observers` (Luau only, its default), `jecs` or `none` (TypeScript's default). |
| `--assets <tool>` | Assets: `asphalt`, to upload images and sounds and type their IDs (the default), or `none` (the default with `--managed partial`). |
| `-V, --version` | Print the CLI's version. |

In a terminal it asks what no flag answers: the name, the language, whether to start from a starter game or an empty project and, for a starter, one place or several, then shows the recommended setup to take in one answer or choose part by part, then which coding agents to set up for (the ones installed here picked), and last whether to make a git repo. It doesn't ask about the install, which `--no-install` turns off. Without a terminal, as when an agent or CI runs it, it asks nothing and takes the defaults. The folder may be a fresh clone: `.git`, a license and the OS's own files stay, and a README, `.gitignore` or `.gitattributes` from GitHub is replaced by the template's, with a warning; the first commit goes on top of the clone's. See [add-ons](/add-ons/) for what each library choice adds.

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

`start` is `starter` or `empty`; an empty project has `"addOns": {}`. `git` says whether the game is a git repo of its own, `committed` whether the first commit is made, and `checked` whether its commit hook ran the game's check on it, which needs the install: with `--no-install` the commit is made unchecked, so run `mise run check` once [`setup`](#setting-up-a-game) has installed it. With `--no-install` and add-ons that change the packages or bring a tool (the default state and player data add-ons add packages; Asphalt, a default, brings a tool), the commit waits for `setup`, which brings them into `pnpm-lock.yaml` and `mise.lock` and then commits. Whenever nothing is installed, `nextSteps` holds that `setup` command. `warnings` says why git or a step was skipped.

If the first commit fails (its hook runs the game's check), the game stays in its folder, uncommitted, and the CLI exits with 1: the JSON has `"ok": false`, `"created": true`, an `error` with what the hook printed, and `nextSteps` with what to run once the check passes: the commit command, or `setup` where nothing is installed.

On any other failure it prints `{ "ok": false, "error": "..." }` and exits with 1, or with 2 when npm kept the flags for itself (put them after `--`).

## Setting up a game

```sh
cd my-game
npx create-baseplate setup
```

`setup` finishes a game whose tools aren't installed: one created without mise or with `--no-install`, one whose install failed, or a fresh clone. It offers to install mise if it's missing (without a terminal it says the command instead), installs the tools and packages as creating does, and makes the first commit if the game has none, which runs the check. It is safe to rerun: in a game that is committed already it only installs, leaving your files, your lockfiles and your history as they are, so run `mise run check` yourself. Run it in the game's top folder. It exits with 1 and says what to do when mise or git's name and email are missing, or the install or the commit fails.

## An empty project

```sh
pnpm create baseplate my-game --start empty [--language typescript]
```

`--start empty` makes a Rojo project and gives it the agent kit, without the starter game: the check, the commit and edit hooks, the guard, the tasks, and the skills that don't need the starter (`drive-studio`, `edit-world`, `release`, `upgrade`). The code is `src/server`, `src/client` and `src/shared`, which `default.project.json` mounts on `ServerScriptService`, `StarterPlayerScripts` and `ReplicatedStorage`, with a greeting each side prints; Studio keeps the place and its map. It has no libraries (no Wally in a Luau project; no Flamework or React in a roblox-ts one), no tests or UI stories and no Renovate setup, and its `AGENTS.md` says so: where code goes is written from the project file, and the agent is told to ask before adding a framework. The check runs what the project has, and its success line names what it didn't run (`not run: format (no biome.json), test (no specs), ui (no stories)`). It takes none of the add-on flags (but `--managed partial` and `--places single`, which it already is) and asks none of their questions, and its map can't be in files or its game in several places: use the starter for those. Its record in `.baseplate/project.json` has `"start": "empty"` and no `addOns`, and `sync` keeps its agent files current as it does any game's. [The layout](/layout/#an-empty-project) lists what it holds.

## Adding Baseplate to an existing project

```sh
pnpm create baseplate adopt [dir]               # the full agent kit, for the project as it is
pnpm create baseplate adopt [dir] --tools-only  # the tooling and the check alone
pnpm create baseplate adopt [dir] --agents claude,codex  # the agent tools to set it up for
```

`adopt` gives a project that Rojo already builds, in Luau or roblox-ts, the same agent kit as an [empty project](#an-empty-project) has, and leaves its code and layout as they are. The kit is what the project qualifies for: the check and its tasks, the commit and edit hooks, the guard, the skills that don't need the starter, and `AGENTS.md`, whose "Where code goes" is written from the project's own `default.project.json`. Your agent can [play the game](/testing/#playing-the-game) with `mise run play`. A project with specs and Jest (Wally's `jsdotlua/jest`, or `@rbxts/jest`) also gets the `write-tests` skill, the `ree` engine emulator and `mise run test`; `build-ui`, `add-feature` and `mise run test:engine` stay with the starter, since they stand on its UI libraries, its layout and its jest-roblox setup. A Luau place saved in Studio without a project file becomes a project first, partially managed: Rojo's syncback writes the scripts (and whatever else is there) of `ServerScriptService`, `ReplicatedStorage`, `ReplicatedFirst` and StarterPlayer's script folders into `src/`, `default.project.json` maps the ones that hold anything, and the place keeps the world, as Studio saved it. Scripts elsewhere (in `Workspace`, `StarterGui`, any other service) stay in the place, and a warning lists them, as Lune reads them from the place; another lists the scripts syncback kept inside a binary `.rbxm`, as it does a model whose children share names, with how to have them as files. That needs Rojo 7.7 or later (syncback), so not with `--no-install` or an older Rojo pinned; two children of the same name straight in a code service stop it, with which to rename. With several places, `--place <file>` names the one in the folder; `.baseplate/project.json` records it as `place`. Given a folder that holds a Roblox project (a `*.project.json`, a Rokit, Aftman or Foreman file, `wally.toml`, roblox-ts in `package.json` or a saved place), `create-baseplate` asks whether to add the agent setup, the tools only, or create a new game in another folder; without a terminal it stops and names `adopt`.

It writes:

- `mise.toml`, locked in `mise.lock`: the kit's tools (Node, Rojo, luau-lsp, Lune and the rest), StyLua and Selene only when the project configures them, Wally when it has a `wally.toml`, the pins of `rokit.toml`, `aftman.toml` or `foreman.toml` at the same versions, and the package manager the project uses (pnpm or Bun at the version `packageManager` names; npm comes with Node, and yarn runs as `corepack yarn`). The manager's file stays, for whoever uses it, and the check has a `pins` step that fails when the two pin a tool at different versions. A pin mise can't take (a GitLab source, a version range) is named in a warning, to pin by hand. A project with its own package manager or `rbxtsc` gets `deps`, `install` and `compile` tasks in `mise.toml` that run them, which take precedence over the kit's.
- The record, `.baseplate/project.json`: the project's name, the version, the language, `"adopted": "agents"` or `"tools"` and the agent tools. The kit's npm packages (`cross-spawn`, `lint-staged`, `rbx-forge`, and in roblox-ts `typescript-language-server`) are in `.baseplate/tooling` with a lockfile of their own, installed there by pnpm (which `mise.toml` pins whichever package manager the project uses), and the packages that check a starter's own tooling are installed only where the project uses them (a starter game); Biome is a mise tool, pinned in `mise.toml` only where the project has a `biome.json` and doesn't list `@biomejs/biome` itself (a Biome of the project's own comes first on the path and stays as it is): the project's `package.json` and lockfile are not touched, and a Luau project gets none. `adopt` says what it changed in each file of yours (`edited` in `--json`): `.gitignore` and `tsconfig.json`, and a settings file it merged into. A roblox-ts project's `tsconfig.json` without `include` gets `"include": ["src"]`, since `rbxtsc` would otherwise compile the kit's TypeScript too. It also gets a reference to `.baseplate/tooling`, so the editor knows how to check `rbx-forge.config.ts`.
- `.baseplate/tooling/`, the kit's scripts and hooks, which the guard keeps agents out of and `sync` replaces whole; the hooks' runner and each agent tool's settings; the skills; `AGENTS.md`; the commit hook (`.githooks`, which `mise run install` turns on unless the project's `core.hooksPath` is already something else); a CI workflow; `.vscode/settings.json` and `.luaurc` (Luau's default mode, not strict, for you to raise) where the project has none, since the check's luau-lsp reads them; and the lines the kit's tasks write (`/build`, `sourcemap.json`, `.env` and the like) in `.gitignore`, each added once however the project already writes it. The tasks write the project's code as a game, and its copy for Jest, to `baseplate.game.project.json` and `baseplate.test.project.json`, so a `game.project.json` or `test.project.json` of the project's own is never written over or ignored, and the project's Rojo project file can have any name. `.claude/skills` is a link to `.agents/skills`, as in a created game, so `sync` keeps the skills current.
- With `--tools-only`: the tooling, `mise.toml`, the packages and the two editor files, without hooks, skills, `AGENTS.md`, the commit hook or Studio's MCP.

Its check runs what the project has, and its last line names what it didn't run and why (`not run: format (no biome.json), test (no specs)`). The convention rules (`naming` and the like) are off, as in an empty project; the safety rules (which side code runs on, a place that doesn't build) are on, and the stack rules only where the project uses Remo, Flamework's networking, ProfileStore or Lapis.

### Code that fails the check on day one

A project's code was written before the check existed, so some of its steps may fail. After the install, `adopt` runs the check once without writing any fixes (`.baseplate/tooling/scripts/baseline.ts`) and records what fails in `.baseplate/project.json`, running it again until it passes:

```json
"check": {
	"known": {
		"analyze": { "src/server/Shop.server.luau": 3 },
		"selene": { "src/shared/Util.luau": 1 }
	},
	"off": { "place": "failing when adopted" }
}
```

Nothing in the code changes.

**Problems in files are counted, and the step stays on.** `check.known` holds how many problems each file had, for `stylua`, `selene`, `editor`, `analyze` (`luau-lsp` in roblox-ts) and ESLint's `lint`. The check fails on any problem in a file that isn't listed, new or old, and on a listed file with more than its number, showing that file's problems. So new code is checked from the first day. They are counted rather than matched, since lines move as you edit: fix one problem in a file and add another, and the file still passes. A renamed or moved file counts as a new one, so move its entry with it. Fixing problems never fails anything; lower the number or delete the entry when you do, so they can't come back. `mise run check` doesn't rewrite a file with a `stylua` or `lint` entry, as it formats and fixes the others.

**A step whose failure can't be counted by file is turned off whole**, in `check.off`: a place that doesn't build, failing tests, Biome's `format`, or a tool that crashes or rejects its configuration. Nothing such a step covers is checked. To turn it on, fix what it reports and delete its line.

The check's last line says how many known problems it let through and which steps are off, `mise run doctor` lists both, `AGENTS.md` says so, and `mise run check -- --include-off` shows everything, without applying fixes. An agent can't add to either list or raise a number: a hook stops it, and stops it running `baseline.ts`, and the check itself fails when `check.known`, `check.off` or `rules` in `.baseplate/project.json` lets through more than the last commit of that file does, whatever wrote the file (the commit that records the baseline is the first reference, and your own commit of a change passes). Lowering and removing are fine.

In roblox-ts, `compile` is never recorded or turned off, since the place, the type-check and the tests work on what it makes: when the TypeScript doesn't compile, `adopt` prints the errors, and the check fails on `compile` until it does (then run `baseline.ts` again for the steps behind it). Without an install (`--no-install`), `adopt` leaves the baseline to `mise exec -- node .baseplate/tooling/scripts/baseline.ts`, which its next steps name.

A file the project has already stays, with Baseplate's version beside it as `<file>.baseplate-new` to merge by hand. The agent tools' settings (`.claude/settings.json`, `.codex/hooks.json`, `.cursor/hooks.json`, `.gemini/settings.json`, `.github/hooks/checks.json`) are the exception: Baseplate's hooks and permissions are merged into the project's file, after its own entries and with every setting of its own kept, so the guard and the hooks work from the first session. Where `AGENTS.md` is the project's, it stays, and `adopt` says to merge what you want of `AGENTS.md.baseplate-new` into it; the install doesn't fail over it. `AGENTS.md` is written after the baseline, so it names what was recorded and the steps turned off. Running `adopt` again on a project that has the kit changes nothing and points to `sync`; if the git tree holds uncommitted work, `adopt` says that `git add -A` would commit it along with Baseplate's files, and names the files to add instead. `sync` keeps the kit current as it does a created game's, from the project as it is now: it finds the project's files again, so an `AGENTS.md` section and a skill follow what the project has added (a `wally.toml`, specs). `sync` doesn't change `mise.toml`'s tools, and never the project's own `package.json` or lockfile, so a tool a later kit needs is for you to add. A project given the tools alone takes the agent setup with a second `adopt`, its `mise.toml` gaining the setup beside it. It doesn't take a project with a `mise.toml` of its own, or a roblox-ts project without a project file; it says so and writes nothing, and a new game in another folder is the way for those. `--json` prints `{ "ok": true, "added": [...], "edited": [...], "clashes": [...], "imported": "rokit.toml", "baseline": [...], "known": { ... }, "nextSteps": [...] }`, where `"baseline"` lists the steps turned off and `"known"` is `check.known`, and for a place also `"place"`, the `"services"` mapped and the scripts left `"outside"` them. When making the project from a place fails, it exits with 1 and says so; Baseplate's files are in place, and running `adopt` again picks up from there.

## Updating a game's agent files

```sh
pnpm dlx create-baseplate@<version> sync          # in the game's folder
pnpm dlx create-baseplate@<version> sync --check  # change nothing; exit 1 if anything would change
```

`sync` brings a game's agent files (`AGENTS.md`, skills, hooks and the agent tools' settings) up to that version's template, for the add-ons in `.baseplate/project.json`'s `addOns` (an empty project has none), and keeps the game's own edits. It exits with 1 when an edit clashes with the template's change, leaving the template's version beside the file as `<file>.baseplate-new`. A starter game normally doesn't need it run by hand: Renovate moves the `version` in `.baseplate/project.json` and the game's workflow runs the sync. An empty project has no Renovate setup, so it stays on its version until you move it: change that version in `.baseplate/project.json` and run `mise run install`, which runs `sync` (an agent does this too: its guard blocks `pnpm dlx`). With `BASEPLATE_CLI` set to a build's `dist/index.js`, `mise run install` runs that build's `sync` instead, as for a version not on npm; so do `mise run add` and `mise run doc`. See [keeping the agent files current](/agents/#keeping-the-agent-files-current).

`sync` also sets the tools Baseplate's tooling runs (Rojo, Lune, luau-lsp, ree, rur, ror and rbx-merge) to the versions that version's tooling was built for, in `mise.toml`, with their entries in `mise.lock` taken from the template's lock. The tooling lists those versions in `.baseplate/tooling/kit-tools.json`; the check (its `pins` step) and `mise run doctor` fail where `mise.toml` pins one at another version, the guard keeps agents from moving one, and the game's Renovate leaves them alone, so they move only with create-baseplate. A project that existed before Baseplate (`adopt`) keeps its own pins.

## Upgrading a game

```sh
pnpm dlx create-baseplate@latest upgrade   # in the game's folder
```

`upgrade` moves a game to the create-baseplate that runs it, in one step: it does what `sync` does (the agent files, `.baseplate/tooling`, the tools the tooling runs and the `version` in `.baseplate/project.json`), then runs `mise install`, `mise run install` and `mise run check`, and stops at the first that fails. Look over the change with `git diff` and commit it. Where an edit of yours clashes with the template's, it stops after the sync, leaving `<file>.baseplate-new` files to merge, and names the commands to run after. It won't move a game to an older version than the one it pins. To create a game in a folder named `upgrade`, write `./upgrade`.

## Changing a game's add-ons

```sh
mise run add                                      # in the game: its add-ons, and what each can be
mise run add -- --data profilestore               # add player data to a game made without it
mise run add -- --data lapis --state charm        # swap one library for another, or several at once
mise run add -- --data none                       # take an add-on back out
```

`mise run add` runs `add` of the create-baseplate the game pins (`pnpm dlx create-baseplate@<version> add`, which works too); with `BASEPLATE_CLI` set to a build's `dist/index.js`, it runs that build instead, as for a version not on npm. It changes a starter game's answers to the add-on questions (`--ui`, `--state`, `--data`, `--components`, `--assets`) as if the game had been created with the new ones, and keeps your own changes: it makes the game twice, with its add-ons as they are and with the new choice, and brings the difference into the game three ways, as `sync` does the agent files. A file the change doesn't touch stays as you have it. A file the new choice brings that you haven't changed is written; one you changed is merged, and where your edits and the change touch the same lines, the new version is left beside yours as `<file>.baseplate-new`, and `add` exits with 1. A file the old choice had goes, unless you changed it: then it stays, and `add` says so. Code of your own that used the old library still does; the check shows where. Swapping one player data library for another doesn't move players' saved data: both keep it in the DataStore named `PlayerData`, in formats the other can't read, so `add` warns, and a game with live players shouldn't swap. Then it records the choices in `.baseplate/project.json`, installs the packages and tools they need (not with `--no-install`), and leaves the change for you to look over with `git diff` and commit.

It doesn't change the game's shape (`--places`, `--managed`), where every file goes, and it doesn't run in an empty or adopted project, which has no add-ons. The game must be on the version that runs it: move the pin and run `sync` first. `--json` prints `{ "ok": true, "addOns": {...}, "written": [...], "merged": [...], "removed": [...], "kept": [...], "skipped": [...], "clashes": [...], "warnings": [...], "nextSteps": [...] }`, and without a choice `{ "ok": true, "addOns": {...}, "questions": {...} }`. To create a game in a folder named `add`, write `./add`.

## Reading the docs offline

```sh
pnpm dlx create-baseplate@<version> doc            # list the topics
pnpm dlx create-baseplate@<version> doc testing    # print one page as Markdown
pnpm dlx create-baseplate@<version> doc --json     # { "ok": true, "topics": [...] } or { "ok": true, "topic", "text" }
```

`doc` prints the pages of this site as that version ships them, so an agent reads the docs for the version a game came from. In a game, `mise run doc <topic>` prints the copy the CLI keeps in `.baseplate/docs` when it creates the game and on each sync, so it works offline; a game without that copy runs `doc` at the version `.baseplate/project.json`'s `version` pins, or the build `BASEPLATE_CLI` names. An unknown topic exits with 1 and names the closest one. To create a game in a folder named `doc`, write `./doc`.

## Checking a machine and a game

```sh
pnpm dlx create-baseplate doctor           # one line per check, a fix under each problem
pnpm dlx create-baseplate doctor --json    # { "ok": true, "checks": [{ "id", "status", "message", "fix" }] }
mise run doctor                            # in a game, for the game alone
```

`doctor` is for when something doesn't work, and before creating a game. On any machine it checks Node against the CLI's `engines`, the platform, git and its name and email, mise (and whether it is installed in a folder this terminal doesn't search yet), the coding agents it finds, and Roblox Studio with Rojo's plugin (on Windows, macOS, and under WSL the Windows one). In a game it also runs the game's own `mise run doctor`: whether mise trusts the folder, the pinned tools and packages are installed, the generated files are there, the commit hook and rbx-merge's git driver are set up, `.env` has all the keys of a task that has some of them (it names the task, and never prints a value), and Studio's MCP server is registered with the agent tools the game was made for. For a missing piece the fix is usually `mise install` or `mise run install`.

Where a newer create-baseplate is out than the game pins, the game's doctor warns, with `pnpm dlx create-baseplate@latest upgrade` as the fix, unless Renovate runs for the game (it has a Renovate config and a commit or branch of Renovate's), since Renovate then opens the update. It asks npm at most once a day, for two seconds at most, and says nothing offline, in CI (`CI` or `GITHUB_ACTIONS` set) or with `BASEPLATE_NO_UPDATE_CHECK=1`.

Each check is `ok`, `warn` or `fail`. It exits with 1 only when a check fails. A game made before `doctor` has no `mise run doctor` until `create-baseplate sync` brings its tooling up to date. To create a game in a folder named `doctor`, write `./doctor`.
