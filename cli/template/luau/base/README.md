# my-game

A Roblox game in Luau, set up for coding agents: one command checks everything, tests and UI run without Studio, and the world lives in files. Works with Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI.

## Start here

`create-baseplate` set the game up, so it's ready to play and change:

1. Run `mise run dev` (with the place's name, in a game with several places) and press Play in Studio.
2. Ask your coding agent for a first change, in your own words: *"Add a button that gives me a coin when I click it, at most once a second."* It writes the button and the server rule behind it, with a test and a UI story; it looks at the story's picture and runs `mise run check` before it stops.
3. Play the change in Studio, then commit; the commit hook checks exactly what you commit.

`AGENTS.md` is what the agent reads; the rest of this file is for you.

## Commands

Install [mise](https://mise.jdx.dev/getting-started.html) once. Day to day:

```sh
mise tasks         # the tasks, with what each does (--hidden adds those other tasks and CI run)
mise run play      # play the game here, without Studio (--window to play it yourself; F8 flags a bug for your agent)
mise run check     # formats, compiles, lints, tests and renders the UI; should pass
mise run dev       # open Studio on the world, serve the code
mise run save      # write Studio's world edits into world/
mise run doctor    # something not working? says what is missing and how to fix it
```

After a fresh clone of the repo, install the tools and packages first:

```sh
mise install       # Node, pnpm, Rojo, Wally, StyLua, Selene, luau-lsp, Lune, ree, rur, ror, rbx-merge
mise run install   # packages, generated files and types, the commit hook, git diff and merge of the world (rbx-merge), Claude Code's language server, Studio's MCP server for the agent tools
```

Platforms: ree, ror and rbx-merge ship builds only for linux-x64, macos-arm64 and windows-x64, so an Intel Mac, Linux on ARM and Windows on ARM can't use them: the tests, `mise run ui` and the world's text diff and merge need them. mise.lock is locked, so `mise install` doesn't skip them there: it fails with `No lockfile URL found for <tool> on platform <platform> (--locked mode)`. Work on an x64 Linux machine, Windows x64 or an Apple-silicon Mac instead.

Keys and local paths go in `.env`: copy `.env.example`, which lists each one.

## Layout

```
src/
  server/              code that runs on the server: its scripts and services
  client/              code that runs on the player's device: the UI root, its scripts and controllers
  shared/              code that runs on both: remotes, types
                       an area with several files of its own gets a folder in each side, like client/ui/
tests/e2e/             end-to-end tests
world/                 the map and lighting, edited in Studio and synced back
wally.toml             the Roblox packages
```

## Working on it yourself

- **Editor:** open the folder in VS Code and install the recommended extensions. The mise extension gives VS Code the pinned tools; luau-lsp reads `.vscode/settings.json` (the check reads it too) and types the game from `sourcemap.json`; StyLua formats on save and Selene underlines lint problems.
- **Other editors:** `.editorconfig` sets tabs and line endings, and any editor with luau-lsp works: give it `.vscode/settings.json` as its settings. Run `mise run check` to format.
- **The commit hook** formats the staged files and runs `mise run ci` on exactly what you commit: lint-staged sets unstaged changes and untracked files aside first, so `git add -p` works. It takes a few seconds, and none when the check just passed on exactly what you commit, or when only Markdown is staged. To commit work in progress anyway, `git commit --no-verify`.
- **Tooling in TypeScript:** scripts, hooks and configs are `.ts`, which Node runs directly; `.baseplate/tooling/tsconfig.json` type-checks them in `mise run check`, and their packages are in `.baseplate/tooling` (`package.json`, and `packages/` for what only some projects use), which `create-baseplate sync` replaces: the game has no `package.json`.
- **Snippets:** in VS Code, type `service` or `controller` in a new file for a skeleton named after the file.

## More

The docs for this game's create-baseplate version are offline, in `mise run doc <topic>` (`mise run doc` lists them):

- `world-and-studio`: building the map in Studio, syncing it back into `world/`, and merging it in git.
- `publishing`: publishing to dev, stable and prod, and rolling back.
- `agents`: what the hooks, the guard and the skills do for a coding agent, and keeping them up to date.
- `environment`: the keys a game reads and the CI secrets.
- `faq` and `troubleshooting`: updates, other package managers, and what goes wrong.

## Stack

|           |                                                                                                                                                                                                            |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language  | [Luau](https://luau.org), strict, type-checked by [luau-lsp](https://github.com/JohnnyMorganz/luau-lsp)                                                                                                    |
| Sync      | [Rojo](https://rojo.space); [rbx-forge](https://github.com/christopher-buss/rbx-forge) runs Studio and syncback                                           |
| Packages  | [Wally](https://wally.run), typed by [wally-package-types](https://github.com/JohnnyMorganz/wally-package-types)                                                                                            |
| Structure | A module and a script per system; remotes declared once with [Remo](https://github.com/littensy/remo), checked with [`t`](https://github.com/osyrisrblx/t) and throttled                                                                             |
| UI        | [Vide](https://github.com/centau/vide), stories in [UI Labs](https://github.com/PepeElToro41/ui-labs) format                                                                                              |
| Checks    | [StyLua](https://github.com/JohnnyMorganz/StyLua) for formatting, [Selene](https://github.com/Kampfkarren/selene) for lint, luau-lsp for types; Lune for place checks; Biome for JSON and the tooling scripts |
| Tests     | [Jest](https://github.com/jsdotlua/jest-lua) run in [ree](https://github.com/Anime-Vanguards/roblox-engine-emulator), and in Studio or Open Cloud through [jest-roblox](https://github.com/christopher-buss/jest-roblox-cli) |
| Tools     | [mise](https://mise.jdx.dev) pins every tool; pnpm installs the tools written for Node (rbx-forge, jest-roblox)                                                                                     |
