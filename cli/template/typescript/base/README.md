# my-game

A Roblox game in roblox-ts, set up for coding agents: one command checks everything, tests and UI run without Studio, and the world lives in files. Works with Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI.

## Start here

`create-baseplate` set the game up, so it's ready to play and change:

1. Run `mise run dev` (with the place's name, in a game with several places) and press Play in Studio.
2. Ask your coding agent for a first change, in your own words: *"Give players 10 coins every minute, and show the count at the top of the screen."* It puts the coins in `game/`, which features build on, and the payout in a feature folder, with their tests and a UI story; it looks at the story's picture and runs `mise run check` before it stops.
3. Play the change in Studio, then commit; the commit hook checks exactly what you commit.

`AGENTS.md` is what the agent reads; the rest of this file is for you.

## Commands

Install [mise](https://mise.jdx.dev/getting-started.html) once. Day to day:

```sh
mise tasks         # the tasks, with what each does (--hidden adds those other tasks and CI run)
mise run check     # formats, compiles, lints, tests and renders the UI; should pass
mise run dev       # compile on save, open Studio on the world, serve the code
mise run sync      # write Studio's world edits into world/
mise run doctor    # something not working? says what is missing and how to fix it
```

After a fresh clone of the repo, install the tools and packages first:

```sh
mise install       # Node, pnpm, Rojo, Sloptor, Lune, ree, rur, ror, rbx-merge
mise run install   # packages, generated files, the commit hook, git diff and merge of the world (rbx-merge), Claude Code's language server, Studio's MCP server for the agent tools
```

Platforms: ree, ror and rbx-merge ship builds only for linux-x64, macos-arm64 and windows-x64, so an Intel Mac, Linux on ARM and Windows on ARM can't use them: the tests, `mise run ui` and the world's text diff and merge need them. mise.lock is locked, so `mise install` doesn't skip them there: it fails with `No lockfile URL found for <tool> on platform <platform> (--locked mode)`. Work on an x64 Linux machine, Windows x64 or an Apple-silicon Mac instead.

Keys and local paths go in `.env`: copy `.env.example`, which lists each one.

## Layout

```
src/
  app/                 entry scripts: start Flamework
  features/            one folder per feature
  game/                the always-on systems features build on, one folder each
  platform/            game-agnostic code that would move unchanged to another game
tests/e2e/             end-to-end tests
world/                 the map and lighting, edited in Studio and synced back
```

## Working on it yourself

- **Editor:** open the folder in VS Code and install the recommended extensions. The mise extension gives VS Code the pinned Node and tools; Biome formats on save and ESLint fixes what it can; the roblox-ts extension shows compile errors as you type.
- **Other editors:** `.editorconfig` sets tabs and line endings, and any TypeScript language server works with `tsconfig.json`. Run `mise run check` to format.
- **The commit hook** formats the staged files and runs `mise run ci` on exactly what you commit: lint-staged sets unstaged changes and untracked files aside first, so `git add -p` works. It takes a few seconds, and none when the check just passed on exactly what you commit, or when only Markdown is staged. To commit work in progress anyway, `git commit --no-verify`.
- **React DevTools:** once the UI is mounted as the build-ui skill (`.agents/skills/build-ui/SKILL.md`) shows, in the file that sets React's dev flags also set `ReactGlobals.__PROFILE__ = true` and call `backend.connectToDevtools()` from `@rbxts/react-devtools-core` when `Workspace.GetAttribute("ReactDevTools") === true`. Then run `mise x -- pnpm dlx react-devtools` in your own terminal, set the attribute `ReactDevTools` to true on Workspace in Studio, and play: the app shows the UI's component tree, props and state. React logs one harmless telemetry error when it connects.
- **Tooling in TypeScript:** scripts, hooks and configs are `.ts`. Node runs them directly, ESLint loads its config through jiti, and `.baseplate/tooling/tsconfig.json` type-checks them in `mise run check`. The packages they run are in `.baseplate/tooling` (`package.json`, and `packages/` for what only some projects use), which `create-baseplate sync` replaces; the game's own packages are in `package.json`.
- **Snippets:** in VS Code, type `service` or `controller` in a new file for a Flamework skeleton named after the file.

## More

The docs for this game's create-baseplate version are offline, in `mise run doc <topic>` (`mise run doc` lists them):

- `world-and-studio`: building the map in Studio, syncing it back into `world/`, and merging it in git.
- `publishing`: publishing to dev, stable and prod, and rolling back.
- `agents`: what the hooks, the guard and the skills do for a coding agent, and keeping them up to date.
- `environment`: the keys a game reads and the CI secrets.
- `faq` and `troubleshooting`: updates, other package managers, and what goes wrong.

## Stack

|           |                                                                                                                                                                                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Language  | TypeScript with [roblox-ts](https://roblox-ts.com), compiled by [Sloptor](https://github.com/howmanyslop/sloptor)                                                                                                                                                                    |
| Sync      | [Rogen](https://github.com/LDGerrits/rogen) over [Rojo](https://rojo.space); [rbx-forge](https://github.com/christopher-buss/rbx-forge) runs Studio and syncback                                                                                                                     |
| Framework | [Flamework](https://flamework.fireboltofdeath.dev): services, controllers, typed networking                                                                                                                                                                                          |
| UI        | [React](https://github.com/jsdotlua/react-lua) with [pretty-react-hooks](https://github.com/littensy/pretty-react-hooks), [Ripple](https://github.com/littensy/ripple) for animation, stories in [UI Labs](https://github.com/PepeElToro41/ui-labs) format, React DevTools in Studio |
| Checks    | ESLint with typescript-eslint, eslint-plugin-roblox-ts, React's rules (react-hooks, react-x) and eslint-plugin-jest; Biome for formatting; Lune for place checks; the tooling scripts are TypeScript, type-checked too                                                               |
| Tests     | [Jest](https://github.com/jsdotlua/jest-lua) run in [ree](https://github.com/Anime-Vanguards/roblox-engine-emulator), and in Studio or Open Cloud through [jest-roblox](https://github.com/christopher-buss/jest-roblox-cli)                                                         |
| Tools     | [mise](https://mise.jdx.dev) pins every tool; pnpm installs packages                                                                                                                                                                                                                 |
