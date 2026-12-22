# create-baseplate

## 0.7.0

### Minor Changes

- 96c1673: `mise run play` can drag, from a point or from what a name or text points to (`"drag Knob 600,270"`), and hold several keys at once (`"key W+Space 1.5"`), so an agent can try a slider, a turn of the camera or a jump forward without writing code for it. It also says less in a new game: one line on why the player has no head, instead of four on Roblox's own head and spawn texture.

### Patch Changes

- 9b90279: The `write-tests` skill says how long `mise run test:engine` can take, that stopping it early can leave a hidden Studio running, and how to see what a passing spec prints. The notes on fonts no longer say that macOS needs a variable set for text in UI pictures.
- 57caea3: Adding the first `.fbx`, `.blend` or other source art no longer leaves four untracked files in `.githooks/`: git ignores the hooks Git LFS writes there for each clone.
- 9b90279: In a new roblox-ts game, a story's picture at a phone's size shows the sizes a phone does. The starter's story now sits in `<RemProvider>`, and the `build-ui` skill says to do so; before, everything sized in rem came out almost half again too large. ESLint also accepts `for (const _ of $range(1, 3))`, the way to repeat something in roblox-ts. In a game you already have, wrap your stories the same way and add `"@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^_$" }]` to `eslint.config.ts`.
- 59311ae: An outdated Rojo plugin in Studio is named for what it is. `mise run doctor` compares its version with the game's Rojo and gives the command that replaces it, where it used to say all was well, and `mise run studio` and `mise run dev` point there. When `mise run studio` fails, it ends what it had started; before, the session kept compiling in the background and `mise run studio:stop` refused to end it.

## 0.6.2

### Patch Changes

- d2c4089: A new game's check passes on macOS. One of the tooling's own tests failed there, which stopped the first commit.
- 40824aa: Update tools and packages in the templates.

## 0.6.1

### Patch Changes

- 04b7cb6: A roblox-ts game no longer kicks players for data a newer server saved. Roblox keeps old servers running after you publish, so a player could join a new server, leave and join an old one, and see "Your data didn't load" once an update had added a saved field. The data check now accepts fields it doesn't know, and the game's notes tell agents to mark a migration that only adds a field `backwardsCompatible: true`, and to ask you to restart the old servers after publishing a migration that removes or changes one.

## 0.6.0

### Minor Changes

- 690e338: Games no longer come with Renovate. Each release pins tools and packages tested together, and `mise run upgrade` moves every pin in `mise.toml`, `wally.toml` or `package.json` that you left at Baseplate's version to the new one, keeping the ones you changed and leaving the ones you added. The tools Baseplate's tooling runs, such as Rojo, move with it as before. The workflows now update with the agent files, merged with your own edits, and the update notice shows in every game.
- 806f5f7: r-engine 0.35, r-interface 0.32 and r-object 0.32. Paths, joints and unions now work in the offline tests and in `mise run play`, a character's touches reach the server, default animations play, and `play` says when a GUI image can't be loaded. `mise run test --engine-specs` says which of your engine specs pass offline now.
- 5dbc30a: Your agent can find what makes a game slow. `mise run cost` estimates what the map costs a phone to draw, names what costs most and lists changes that would cut it, and `--try <number>` shows what one of them saves and how the map looks after it. `mise run test --profile` and `mise run ui --story <path> --profile work,alloc` say where the script time went, on the client and the server, and a new `improve-performance` skill says how to use them. The `write-tests` skill now says to see a bug happen before fixing it, and to keep a test only for one that broke a rule your game relies on.
- 5f8d49d: A fully managed game keeps more of what you set in Studio. `world/` now holds the settings of `Players`, `HttpService`, `VoiceChatService` and the chat windows, and the translation tables in `LocalizationService`; before, a save left them out without a word. A save also names any changed setting of a service `world/` doesn't map, with the line that keeps it. When Studio opens but can't connect, as Studio 0.751 does with rbx-forge 2.4.1, `mise run studio` says so and goes on, and `mise run save` says how to save the map from Studio itself.
- 5dbc30a: A save checks itself: after `world/` is written, the map is built again from it and compared with what Studio saved, and anything missing or different is named while Studio still has it. Two instances whose names differ only in capitals are refused with their names, where the save used to drop the whole folder without a word, and an infinite number in an attribute no longer leaves a file that blocks every later save. When Studio opened without connecting, `mise run save` takes what Studio itself last saved.

### Patch Changes

- d024ee0: A game's agent text is shorter and correct in every shape. `AGENTS.md` gives the `mise run play -- --help` and `mise run ui -- --help` forms that print the tasks' own help, says to run a tool that isn't found as `mise x -- <tool>`, and in a roblox-ts game points the Reflex example to the `build-ui` skill. A multi-place game's `AGENTS.md` names files the game has, its roblox-ts version no longer garbles the shared code's folders, and only the skills that use a place's paths carry the note on them. The `edit-world` skill keeps merges and art in files of their own, `drive-studio` says it is for what `mise run play` can't answer, and roblox-ts specs learn how to reset a module between tests. ESLint no longer reports a state setter in an `Event` handler as an infinite render loop, and the Luau `build-ui` rule no longer fires on every client file.
- d199921: The check no longer hangs on a script that loops without yielding: the engine steps stop after a limit of real time and say why. A failed test leads with its cause, the server's wait before the client's, and a failed spec with Jest's count; errors in boot, play and story pictures name their source files and fold the packages' frames into a count; r-engine's StarterPlayerScripts warning is gone. The editor step runs after the type-check, so an error shows once, as does an unused local in Luau. Turning a step back on in `.baseplate/project.json` reruns it, the DataStore rule names the game's own data library, and the sourcemap is written by one script in both languages, without a shell, so a path with a space works on Windows.
- 0f3785e: A game whose project file mounts `server/`, `client/` and `shared/` folders inside feature folders (`src/shop/server`), as Rogen writes it from a `generate:before` task, passes the check. It used to fail on every file outside `src/server`, `src/client` and `src/shared`.
- 37308bd: When a flagged moment looks different after a change, `mise run play --flag` says that the replay repeats the keys and clicks, not where they led, so an agent doesn't take a changed walk for a fixed bug.
- 33c68b9: The hooks work in more places and say less that isn't so. In TypeScript games the edit hook reads Sloptor 3's type errors again, lists errors in other files apart from yours, checks your Luau files and tells the agent when ESLint rewrote what it wrote. In a new clone or worktree the hooks install the packages first instead of crashing, and the commit hook finds mise when your git client's PATH lacks it. The stop hook no longer blocks every turn when the project was already failing, and keeps sending the agent back while it is fixing. Claude Code's PowerShell tool on Windows gets the guard and the edit hook, Codex's hooks run on Windows, Cursor's agent now sees the edit hook's problems, and Copilot runs each hook once. The edit hook leaves alone what `git pull` or `git checkout` brings in, and the commit hook leaves alone files the check doesn't format.
- b96c8d9: A game has `mise run upgrade`, which moves it to the latest create-baseplate. The update notices, doctor and the `upgrade` skill now give that command, so everything you run inside a game is a `mise run` task.
- b5e3303: `mise run doc publishing` says how to keep game passes and developer products, and when Bedrock is worth adding for them.
- f08eb20: Creating a game in a fresh clone replaces its `README.md`, `.gitignore` and `.gitattributes` only when git has them as they are, and keeps the folder's name as you typed it. Adopting a roblox-ts project without a lockfile installs it with its own package manager, and adopt exits with 1 when its install or check fails. Every message names a command you can run where you are: `mise run upgrade` inside a game, and `npx create-baseplate …` outside one. `setup` finishes adopted projects too, `sync` keeps `.claude/skills` however a clone has it, doctor no longer warns about what a tools-only project can't fix, and create checks for Node 22.12 or later.
- 5c1821f: The `write-tests` skill's end-to-end helper says how long it waited, as the starter's does, and a game's workflows leave mise-action's GitHub token to its default.
- e2f5f6c: `mise run save` no longer refuses a game's map because of its UI stories, such as `Game.storybook.luau`, and the first save of a new game writes nothing that you didn't change.
- 4f7c6ba: A Luau game's `.env.example` says that `mise run check` needs no key, and its `.gitattributes` says why source art goes to Git LFS, as a roblox-ts game's do.
- 398fd30: Agents use Studio's new place tools with care. Where the map is in your own place (`--managed partial`), an agent opens it from Studio's Start Page itself instead of asking you to, and never closes or switches a place you have open. The `edit-world` skill says an agent can keep building during a playtest and try the change without stopping it.
- 43715da: `sync` now names each agent file this version dropped that your game had changed, such as an old skill you edited, so you can decide whether to delete it; before, it stayed without a word. And the commit hook keeps a script's executable bit when git ignores file modes, as Git for Windows does, so a shell script you add on Windows still runs on macOS, Linux and CI.
- 0c03bbf: `mise run upgrade` moves a game to a release on the day it comes out. In a Luau game it ran the release before for the first day, because pnpm skips a package younger than that.
- 22a3f1d: The agent hooks run on native Windows in Cursor, Gemini CLI and Copilot, and in Codex started in any folder of the game. In PowerShell, `.agents/hooks/run` starts `.agents/hooks/run.cmd`, which runs the hook even when Windows' execution policy runs no scripts, finds mise where its installers put it, passes text that isn't ASCII through intact, and keeps the guard blocking Studio's live tools and publishing when mise is missing. `mise run doctor` warns when Claude Code is installed on Windows without Git Bash, which its hooks need. A game created on Windows keeps its hook scripts executable for clones on macOS and Linux.

## 0.5.0

### Minor Changes

- The first release. `npm create baseplate` creates a Roblox game set up for coding agents, in Luau or roblox-ts: one `mise run check`, hooks that run it and stop what only you should decide, skills, offline tests and UI stories, for Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI. Start from the starter game or an empty project, with one place or several, and the map in files or in Studio. Run it in the folder of a game you already have to add Baseplate to it. In a game, `mise run doctor` checks the machine and the game, `mise run doc` reads the docs offline, and `mise run dev` says when a newer create-baseplate is out.
