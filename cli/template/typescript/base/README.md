# my-game

A Roblox game in roblox-ts, set up for coding agents: one command checks everything, tests and UI run without Studio, and the world lives in files. Works with Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI.

## Start here

`create-baseplate` set the game up, so it's ready to play and change:

1. Run `mise run dev` (with the place's name, in a game with several places) and press Play in Studio.
2. Ask your coding agent for a first change, in your own words: *"Add a button that gives me a coin when I click it, at most once a second."* It writes the button and the server rule behind it, plays the result with `mise run play`, and runs `mise run check` before it stops.
3. Play the change in Studio, then commit; the commit hook checks exactly what you commit.

`AGENTS.md` is what the agent reads; the rest of this file is for you.

## Commands

Install [mise](https://mise.jdx.dev/getting-started.html) once. Day to day:

```sh
mise tasks         # the tasks, with what each does (--hidden adds those other tasks and CI run)
mise run play      # play the game here, without Studio (--window to play it yourself; F8 flags a bug for your agent)
mise run check     # formats, compiles, lints, and runs the tests and UI stories; should pass
mise run dev       # compile on save, open Studio on the world, serve the code
mise run save      # write Studio's world edits into world/
mise run doctor    # something not working? says what is missing and how to fix it
```

After a fresh clone of the repo, install the tools and packages first:

```sh
mise install       # Node, pnpm, Rojo, Sloptor, Lune, r-engine, r-interface, r-object, rbx-merge
mise run install   # packages, generated files, the commit hook, git diff and merge of the world (rbx-merge), Claude Code's language server, Studio's MCP server for the agent tools
```

Platforms: the pinned tools have builds for linux-x64, macos-arm64 and windows-x64. On an Intel Mac, or Windows or Linux on ARM, `mise install` fails with `No lockfile URL found for <tool> on platform <platform> (--locked mode)`.

Keys and local paths go in `.env`: copy `.env.example`, which lists each one.

## Layout

```
src/
  server/              code that runs on the server: the entry script, services
  client/              code that runs on the player's device: the entry script, the UI root, controllers
  shared/              code that runs on both: network events, types
                       an area with several files of its own gets a folder in each side, like client/ui/
tests/e2e/             end-to-end tests
world/                 the map and lighting, edited in Studio and synced back
```

## Working on it yourself

- **Editor:** open the folder in VS Code and install the recommended extensions. The mise extension gives VS Code the pinned Node and tools; Biome formats on save and ESLint fixes what it can; the roblox-ts extension shows compile errors as you type.
- **Other editors:** `.editorconfig` sets tabs and line endings, and any TypeScript language server works with `tsconfig.json`. Run `mise run check` to format.
- **The commit hook** formats the staged files and runs `mise run ci` on exactly what you commit: lint-staged sets unstaged changes and untracked files aside first, so `git add -p` works. It takes a few seconds, and none when the check just passed on exactly what you commit, or when only Markdown is staged. To commit work in progress anyway, `git commit --no-verify`.
- **Tooling in TypeScript:** scripts, hooks and configs are `.ts`, which Node runs directly. The packages they use are in `.baseplate/tooling`, which `mise run upgrade` replaces; the game's own are in `package.json`.

## More

`mise run doc` lists the docs for this game's create-baseplate version, which are offline, and `mise run doc <topic>` prints one: the map and Studio, publishing, updating, keys, and what to do when something goes wrong.

## Stack

|           |                                                                                                                                                                                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language  | TypeScript with [roblox-ts](https://roblox-ts.com), compiled by [Sloptor](https://github.com/howmanyslop/sloptor)                                                                                                                                                                    |
| Sync      | [Rojo](https://rojo.space); [rbx-forge](https://github.com/christopher-buss/rbx-forge) runs Studio and syncback                                                                                                                     |
| Framework | [Flamework](https://flamework.fireboltofdeath.dev): services, controllers, typed networking                                                                                                                                                                                          |
| UI        | [React](https://github.com/jsdotlua/react-lua) with [pretty-react-hooks](https://github.com/littensy/pretty-react-hooks), stories in [UI Labs](https://github.com/PepeElToro41/ui-labs) format                                                                                       |
| Checks    | ESLint with typescript-eslint, eslint-plugin-roblox-ts, React's rules (react-hooks, react-x) and eslint-plugin-jest; Biome for formatting; Lune for place checks; the tooling scripts are TypeScript, type-checked too                                                               |
| Tests     | [Jest](https://github.com/Roblox/jest-roblox) run in [r-engine](https://github.com/Anime-Vanguards/r-engine), and in Studio or Open Cloud through [jest-roblox](https://github.com/christopher-buss/jest-roblox-cli)                                                         |
| Tools     | [mise](https://mise.jdx.dev) pins every tool; pnpm installs packages                                                                                                                                                                                                                 |
