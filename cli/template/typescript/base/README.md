# my-game

A Roblox game in roblox-ts, set up for coding agents: one command checks everything, tests and UI run without Studio, and the world lives in files. Works with Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI.

## Start here

`create-baseplate` set the game up, so it's ready to play and change:

1. Run `mise run dev` (with the place's name, in a game with several places) and press Play in Studio.
2. Ask your coding agent for a first change, in your own words: *"Give players 10 coins every minute, and show the count at the top of the screen."* It adds a feature folder with its tests and a UI story, looks at the story's picture, and runs `mise run check` before it stops.
3. Play the change in Studio, then commit; the commit hook checks exactly what you commit.

`AGENTS.md` is what the agent reads; the rest of this file is for you.

## Commands

Install [mise](https://mise.jdx.dev/getting-started.html) once. Day to day:

```sh
mise tasks         # the tasks, with what each does (--hidden adds those other tasks and CI run)
mise run check     # formats, compiles, lints, tests and renders the UI; should pass
mise run dev       # compile on save, open Studio on the world, serve the code
mise run sync      # write Studio's world edits into world/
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
- **Tooling in TypeScript:** scripts, hooks and configs are `.ts`. Node runs them directly, ESLint loads its config through jiti, and `tsconfig.node.json` type-checks them in `mise run check`.
- **Snippets:** in VS Code, type `service` or `controller` in a new file for a Flamework skeleton named after the file.

## Changing the world

The map, lighting and the assets the code uses live in `world/` and change in Studio. `world/` maps `Workspace`, `Lighting`, `ReplicatedStorage.Assets`, `ServerStorage`, `StarterGui`, `StarterPack`, `StarterPlayer` (its settings and `StarterCharacter`), `SoundService`, `Teams`, `TextChatService` (its settings) and `MaterialService`: put what clients need in `ReplicatedStorage.Assets`, what only the server needs in `ServerStorage`, and UI you design in Studio in `StarterGui`. The rest of `ReplicatedStorage`, `ServerScriptService` and `StarterPlayerScripts` are the code's.

1. `mise run dev` opens Studio on the world, with the code synced in. Before it rebuilds the place, it syncs back what you saved in Studio and didn't sync, so a session isn't lost; when `world/` changed since the place was built (a pull, a branch switch), it merges Studio's edits into it first, as below.
2. Build in Studio, by hand or through your agent (Studio's MCP). Keep each area or asset in one `Model` or `Folder`, named for what it is: each becomes one `.rbxm` in `world/`, and names may repeat inside it. Two loose instances directly in `Workspace`, or directly in a folder such as `ReplicatedStorage.Assets`, with the same name stop the sync until one is renamed or grouped.
3. Save in Studio, then `mise run sync`: it writes what changed into `world/`, and deletes what you removed. It stops, and lists them, when the place holds instances neither the code nor `world/` maps, which the sync would drop: move them under a mapped folder, or map their service in `world/default.project.json`.
4. `git diff` shows each changed `.rbxm` as its instances and properties (rbx-merge, set up by `mise run install`). Commit the world with the code it goes with.

Pulling or switching branch while Studio is open is fine: `mise run sync` merges what Studio changed into the new `world/` as git would, rbx-merge for the `.rbxm` files, and lists what merged and any conflict with the steps to resolve it. Studio's place doesn't show the pulled changes until it restarts: after the sync, press Ctrl+C in the `mise run dev` terminal and run it again (`mise run studio:restart` does it for a session an agent started). Without git here, the sync refuses instead. Branches that changed different instances merge by themselves; when both changed the same property, rbx-merge writes `.rbxmerge/<file>/conflicts.txt` to pick a side in, then `rbx-merge resolve --stash-dir .rbxmerge/<file> --out <file>`. GitHub's merge button can't run rbx-merge, so it calls any `.rbxm` both sides changed a conflict: merge the base into your branch locally (`git merge origin/main`), where rbx-merge combines them, and push. Each git worktree gets its own Studio, so you and your agents can build in parallel. Terrain is one file that can't be merged: one person changes it at a time.

On a pull request, CI writes what changed in each `.rbxm` (rbx-merge's text, base against branch) to the job's summary, because GitHub shows a binary file as "not shown": open the check's **Summary** to review the world. A pull request that leaves the world alone, and a game created with `--managed partial`, which keeps no world files, get no such section.

## Publishing

The first version goes out from Studio, which also creates the experience: `mise run build`, open `build/game.rbxl` in Studio, and use **File > Publish to Roblox**. After that, publish from git: `mise run doc publishing` covers the keys, and `mise run publish` publishes from your machine.

`.github/workflows/publish.yml` publishes the game through Open Cloud from git, never from a place edited by hand: main to a dev place each time CI passes on it, a version tag (`v1.2.0`) to the live game once someone approves it, after an optional stable place for testers. Each target is a GitHub environment (`dev`, `stable`, `prod`) holding the secret `ROBLOX_PUBLISH_API_KEY`, a key with `universe-places:write` on that target's experience (`prod`'s also needs `universe-datastores.control:snapshot`, because the workflow snapshots the DataStores before it publishes), and its places are the variables `ROBLOX_<TARGET>_UNIVERSE_ID` and `ROBLOX_<TARGET>_PLACE_ID`; a target without them is skipped. Give `prod` required reviewers, or every tag goes live. `mise run publish` publishes the same way from your machine, with the keys in `.env`, but takes no snapshot.

What ships is a release build (`mise run publish:build`, `build/release.rbxl`): the place of `mise run build` without `DevPackages` (Jest and the other test frameworks), the specs, stories and storybooks, and Rojo's link attributes, none of which players need and all of which a client would download. `mise run check` builds it too and fails if any of them is still in. Open Cloud's place publishing doesn't update unions, so the check fails on one: export it from Studio (right-click > Export Selection) and import it as a `MeshPart` with the 3D Importer. It doesn't update `SurfaceAppearance`, wrap layers or editable images and meshes either, but the check only warns about those: after a CI publish that changed one, check it in the published place, and if it didn't update, publish that version from Studio (`mise run build`, open `build/game.rbxl`, **File > Publish to Roblox**). The dev job publishes only the commit that is still main's head, and says so in its log when it skips an older one.

### Rolling back

Every published version comes from a commit, so to put an earlier version live, publish that commit again. Tag it with a new version tag (`git tag v1.2.1 <earlier commit> && git push origin v1.2.1`; a tag is only ever new, so you can't reuse `v1.2.0`), and the workflow publishes it to stable and prod once someone approves it; the commit must have passed CI on main. For dev, which follows main, revert the change on main and let the revert publish: dev skips a commit that is no longer main's head, so re-running an old run doesn't put it live. In an emergency, `mise run publish` from a checkout of the earlier commit publishes it from your machine, with the keys in `.env`.

Publishing restores nothing but the place. The DataStore snapshot prod's publish takes (`.baseplate/tooling/scripts/snapshot.ts`) copies nothing and restores nothing by itself: after it, Roblox keeps the value each key's next write replaces as a version, for at least 30 days. To undo data a release corrupted, read the affected keys' older versions through Open Cloud's data store API (or the Data Stores Manager in Creator Hub) and write the good values back; see Roblox's [data store versioning](https://create.roblox.com/docs/cloud/guides/data-store-api-handling) docs.

To try a branch on Roblox's servers before it reaches main, with friends or on a phone, publish it to a test place of your own: create an experience for it (or a place in the group's), put its IDs and a key for it in `.env` (`.env.example` lists them), and run `mise run publish`. Never point `.env` at the dev or live place: CI publishes those.

## CI and updates

`.github/workflows/ci.yml` runs `mise run ci` on Linux for every push and pull request: formatting, compile, lint, the place check, and the tests in ree. A second job runs every spec in real Roblox through Open Cloud, on pushes to main and when you run CI by hand but not on pull requests, once you add the repository secret `ROBLOX_OPEN_CLOUD_API_KEY` and the variables `ROBLOX_UNIVERSE_ID` and `ROBLOX_PLACE_ID` (Settings > Secrets and variables > Actions); with the variables but no key it fails. Use an experience made only for tests, never the live game's: each run uploads to its place, and the key can write every place of the experience it's made for. The key needs the `universe-places:write` and `universe.place.luau-execution-session:write` scopes on that experience; [jest-roblox's README](https://github.com/christopher-buss/jest-roblox-cli) has the details.

`.github/renovate.json` keeps packages and tools up to date. A tool's pin also needs its checksums in `mise.lock`, which `.github/workflows/renovate-fixups.yml` adds on Renovate's branches. The agent files (`AGENTS.md`, the skills, the hooks and the agent tools' settings) follow the create-baseplate version in `package.json`'s `baseplate.version`: when Renovate moves it, the same workflow runs `create-baseplate sync`, which brings them up to that version's template and keeps your own edits, merging them as git would (`.baseplate/agent-files.json` records what the template last wrote). Where your edit and the template's change touch the same lines, it leaves the template's version beside yours as `<file>.baseplate-new`, and the check fails until you merge it and delete that file. If you move the pin yourself, `mise run install` runs the sync. For CI to run again on that commit, create a GitHub App with Contents read and write, install it on the repository, and add its client ID and private key as the secrets `BOT_APP_CLIENT_ID` and `BOT_APP_PRIVATE_KEY`.

## What it gives an agent

- **One command checks everything.** `mise run check` formats, compiles, type-checks, lints, builds the place, verifies every import in it resolves, runs the tests and renders the UI stories, in about three seconds.
- **Tests run without Studio.** Jest specs and end-to-end tests, with the real server and a client talking through remotes, run in [ree](https://github.com/Anime-Vanguards/roblox-engine-emulator), an emulated Roblox engine, in a few seconds. The same specs run in real Studio or Open Cloud through [jest-roblox](https://github.com/christopher-buss/jest-roblox-cli) (`mise run test:engine`).
- **It can see the UI.** `mise run ui` renders every story offline with [rur](https://github.com/Anime-Vanguards/roblox-ui-renderer) and prints where each picture is.
- **roblox-ts mistakes fail early.** Strict TypeScript, typed networking and ESLint's roblox-ts rules catch the JavaScript habits agents bring (`.length`, `null`, truthiness) and server code imported on the client.
- **The world is files, apart from the code.** Studio edits the map and [rbx-forge](https://github.com/christopher-buss/rbx-forge) syncs it back into `world/` as `.rbxm` files that [rbx-merge](https://github.com/kennethloeffler/rbx-merge) diffs and merges as text, while Rojo serves only code. The map is typed: `Workspace.SpawnLocation` compiles only if it exists.
- **Each feature is one folder.** [Rogen](https://github.com/LDGerrits/rogen) routes its `server/`, `client/` and `shared/` folders to the right place in the game.
- **Instructions where agents look.** `AGENTS.md` covers the layout, adding a feature and the rules; `.agents/skills/` (linked as `.claude/skills/`) covers tests, the world and Studio.
- **Hooks hold the rules, in Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI.** Before the agent ends its turn, a stop hook runs `mise run check` and hands back any failure; it skips the check when nothing changed since the last pass. After each edit, and after each shell command that writes the game's files, a hook formats them, applies ESLint's safe fixes, type-checks them when no language server saw the write, and hands the problems left to the agent right away (in Claude Code, Codex, Copilot and Gemini CLI; in Cursor it only fixes). A guard blocks what agents get wrong here, and says what to do instead: editing generated files, skipping the commit hook, npm or yarn, printing `.env`, publishing, and Studio's `open_cloud_invoke` and `execute_luau` that reaches the live game's data. Each tool's config (`.claude/settings.json`, `.codex/hooks.json`, `.cursor/hooks.json`, `.github/hooks/checks.json`, `.gemini/settings.json`) runs the same hooks (in `.baseplate/tooling/hooks/`, through the shim `.agents/hooks/run`), and a hook that can't find mise lets the agent carry on, except the guard, which still blocks publishing and Studio's live tools. Codex runs project hooks once you trust them with `/hooks`, Gemini CLI once you trust the folder.
- **Type errors as it edits.** In Claude Code, the project's own TypeScript language server reports errors after every edit and answers go-to-definition and hover, with the roblox-ts types.
- **Every commit is checked.** A git hook runs `mise run ci` on exactly what is being committed, whichever agent or person commits.
- **Ready for parallel and cloud agents.** In a git worktree, the check installs the packages it needs and the keys come from the main checkout's `.env`; each worktree gets its own Studio session. `.agents/hooks/cloud-setup.sh` installs mise, the tools and the packages on a fresh Linux machine: Claude Code's cloud sessions run it as a SessionStart hook, Cursor's cloud agents from `.cursor/environment.json`, and Codespaces from `.devcontainer/devcontainer.json`. For Codex cloud, set the environment's setup script to `bash .agents/hooks/cloud-setup.sh --force`. GitHub Copilot's cloud agent gets the same from `.github/workflows/copilot-setup-steps.yml`. None of them has Roblox Studio, so story pictures there have no text.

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
