# create-baseplate

## 0.16.0

### Minor Changes

- afb6f25: `mise run dev` ends by itself when you close Studio, after your last save is in `world/`. With `--managed partial` it keeps running, as your map is in a place of your own.
  
  Games run on Node 26, and their tests on Jest 3.21 and jest-roblox 0.5: a failing spec in Roblox now shows its line in the TypeScript too. Luau games get Jest from `roblox/jest` in place of `jsdotlua/jest`.

### Patch Changes

- 3279688: An end-to-end test that fails leads with the wait that gave up first. Before, it led with the shortest one, which could be a wait that only followed from it.
  
  The docs no longer say that the character in `mise run play` can't walk without Studio installed: it walks and jumps, without animation.
- 4a2f65a: r-engine 0.42, r-interface 0.37 and r-object 0.39: in tests and `mise run play`, characters sit on seats they touch and jump as high as in Roblox, and layout, sounds and physics are closer to it. `mise run render` and `mise run cost` show light, particles and terrain closer to what Roblox draws.
  
  TypeScript games compile with Sloptor 3.1, which brings back the output of a file that was gone for a moment during a build. Before, the game could wait forever for that module.

## 0.15.6

### Patch Changes

- 05ec7bb: `mise run upgrade` works again. It stopped in 0.15.5 with `ERR_PNPM_NO_MATURE_MATCHING_VERSION`, because the CLI used a package that was only days old, which a game refuses.

## 0.15.5

### Patch Changes

- f4bf83b: Update tools and packages in the templates.
- d0da7ad: `mise run play` has the terrain saved in your map: players walk, jump and swim in it, and the mouse and raycasts hit it. This updates r-engine to 0.39.0, r-interface to 0.34.0 and r-object to 0.36.0.

## 0.15.4

### Patch Changes

- 5fd59ea: r-engine 0.38, r-interface 0.33 and r-object 0.35: animations, character physics and terrain in tests, text and borders in UI pictures, and light, shadows and materials in renders are closer to Roblox's, and `mise run cost` counts draws closer to it. `mise run play` draws the terrain that code fills, and says how many lines it lost when a game prints too much.

## 0.15.3

### Patch Changes

- 7fcef0d: `mise run install` puts the commit hook back to each checkout's own after Claude Code has made a worktree. That has git run the main checkout's hooks everywhere, and `mise run doctor` then said that commits weren't checked, with a fix that did nothing.

## 0.15.2

### Patch Changes

- a78807d: `mise run ui diff <ref>` works in a TypeScript game whose `default.project.json` is written by a generator such as Rogen, and mounts the code as it was at that ref. It stopped there, because git doesn't hold the file.

## 0.15.1

### Patch Changes

- b1c4a01: `mise run test` no longer reports a pass when the specs ran out of simulated time before Jest was done. It fails, and names the spec and the test it was in. Tests that wait for minutes together now finish too: a run stops only when no test has started for a simulated minute.
  
  `mise run where` prints a client file's path in the running game, under `Players.LocalPlayer.PlayerScripts`, along with the original in `StarterPlayerScripts`. `mise run play` refuses `client` code that requires the original, which loaded a second copy of the module that the game never used.
  
  `mise run ui diff <ref>` compares with the UI as it was at that ref in TypeScript games too, where it always found no difference. For a story the ref doesn't have, it says so.
  
  On Windows, the check no longer fails now and then in a folder whose path has letters outside ASCII, where two steps could make the same link at once.

## 0.15.0

### Minor Changes

- 4886d6a: Agents test on a simulated weak phone in Studio before they ask you to pick up a real one. The `drive-studio` skill has a short recipe for a phone's screen, touch, graphics quality and memory, which puts your own Studio settings back afterwards.
  
  Agents are also reminded of the Studio and performance skills when they start such work without having read them, such as after a long conversation was summarized. Codex asks you to approve the hooks again, since this changes them.

## 0.14.0

### Minor Changes

- 975fa35: `create-baseplate sync` is now `create-baseplate upgrade --files-only`, and `sync --check` is `upgrade --check`. `mise run studio:show` is now `mise run studio --show`, which also opens Studio when it isn't open yet.
- 8aaae25: `mise run world:pull <link>` brings a map that was built in a place on Roblox into `world/`, for games that keep the map in files. Your agent does it when you give it the link. The first pull adds and updates, and deletes nothing. It remembers the place, so after that `mise run world:pull` brings in what was changed there since, merged with your own edits. It works with several building places, in games with several places, and with a `.rbxl` saved from Studio, which needs no key. Loose parts that share a name, which can't be files of their own, arrive in a folder.
  
  The publishing docs say how to roll back at once through Roblox's Version History, without waiting for CI.

### Patch Changes

- 6be1784: `mise run save` accepts folders in which names repeat, such as `Workspace.Trees` with fifty parts called `Tree`: such a folder becomes one file. Only names directly in a service still have to be unique.
- f54765d: `mise run where` takes several files at once, and in a roblox-ts game `mise tasks` lists `compile`.

## 0.13.0

### Minor Changes

- 12f42f6: The check now catches two mistakes with Roblox's API that nothing reported before:
  
  - Creating a deprecated class, such as `BodyVelocity`. The message names what to use instead. To use one on purpose, say why: `-- deprecated: <why>` on the line in Luau, an ESLint disable comment in roblox-ts.
  - In Luau, setting a property that a script can only read, such as a `MeshPart`'s `MeshId` or a part's `Mass`.
  
  Agents can make 3D models. The new `make-models` skill has them write a model as a three.js script, and `mise run model art/chest.mjs` builds it into a `.glb`, pictures it from four sides as Roblox draws it, and says what Roblox would refuse or leave out. It takes a `.glb` from Blender or elsewhere too. Nothing is uploaded: you import the file yourself, and the hook that guards Studio now also stops an agent's Luau that uploads an asset to your account.
- a3ae687: A game's `AGENTS.md`, which an agent reads in every session, is shorter and says first what matters most:
  
  - What goes wrong without a warning: a save that kicks its player, a client that can send anything, a map that hasn't arrived yet, other agents on the machine.
  - A "Read first" table of which skill to read before which work.
  - What to write down and where: how to work on an area in a skill, lasting decisions in `docs/internals/`, the rest in the commit.
  
  Saved data, the state players see and remotes moved to a new skill, `save-and-sync`, which agents hear about when they first look at that code.

### Patch Changes

- a3370bc: The docs that come with a game say how to add Asphalt for many images and sounds, how to bring in 3D models from Blender or three.js, and which of Claude Code's tools you can turn off for a leaner start.
- 573dfc0: A new game's first check no longer fails when GitHub is briefly unavailable while Selene fetches its list of Roblox's API: the download is tried again, as the others already were.

## 0.12.3

### Patch Changes

- 26160b3: - A game's CI keeps Roblox's types for luau-lsp between runs, so a run no longer fails when GitHub doesn't serve them.
  - Opening Studio leaves a file in `world/` as it was when only its notation would change, such as `{ "Tags": ["Coin"] }` to `["Coin"]`.
  - `mise run test`, `play` and `ui` print their own help for `--help`, and `mise run test` takes the `--verbose` that agents add.
  - The docs say what to run in each new git worktree, for tools with a setup script.
  - `mise run play "click Buy"` presses a label whose button is a clear one laid over it, instead of calling it covered.
- 41e4a03: A game's install and check try a download again when GitHub or the network fails for a moment, rather than failing on the first 503.
- a0d0875: - Agents hear which skill covers a file when a shell command first shows it, before they change it. Claude Code's path rules only load for its own file tools, which agents seldom use. A skill read in a loop over several is no longer named again.
  - `mise run play` also takes a button by its place, such as `Shop.Buy`, as `mise run ui` does, and its help says which pictures a later run keeps.
  - `AGENTS.md` says that an optional field needs no migration (TypeScript), and that a new worktree has no packages until a first task has run.

## 0.12.2

### Patch Changes

- 1dbfe9e: - `mise run render --script` with `--moments` no longer draws the whole map when the script waits, as requiring a game's client code can.
  - In `mise run play`, a click or press on something scrolled out of view, cut off, off the screen or under another button now fails and says which, rather than pressing what is on top.
  - A game's own TypeScript scripts can be checked with node's types: a `tools/tsconfig.json` that extends `.baseplate/tooling/tsconfig.node.json`.
  - `mise run render -- --help` prints the help instead of crashing.
  - The docs' examples for starting from a given save begin with a copy of a new player's data.
  - `AGENTS.md` says less about when the hooks run, and no longer tells an agent without Studio not to read a skill that editing `world/` brings up.

## 0.12.1

### Patch Changes

- a324bf5: Agents can no longer kill processes by name, pattern or port (`pkill`, `killall`, `kill $(pgrep ...)`, `taskkill /IM`, `Stop-Process -Name`), which on a machine with several agents and Studio sessions can hit somebody else's, or the agent itself. Killing a pid they have still works.
  
  `AGENTS.md` now opens with a place for what your game is, who plays it and what you never give up, asks an agent to tell you when a rule is in its way instead of working around it, and says where knowledge about one feature goes. An upgrade adds these to your `AGENTS.md`; fill in "The game", or delete it if you say it elsewhere.

## 0.12.0

### Minor Changes

- d885db8: **`git push` runs the whole check first** (`mise run check --all`), on exactly what is pushed. While you work on a TypeScript game, `mise run check` and the hooks at the end of a turn and on a commit now run only the specs that import something that changed, however far, so a check of a big game takes seconds and the push catches the rest. A push waits for nothing when the whole check passed on that commit before, in any worktree, or when it brings only Markdown, a tag or a deleted branch. A Luau game's check always runs every spec, so its pushes seldom wait.
  
  You can skip it with `git push --no-verify`; agents can't. Git LFS's own push hook still runs.

### Patch Changes

- 8c3ead9: An agent hears less of what its next edit settles by itself: after an edit, the hook no longer reports an import of a file that isn't written yet, or a name that nothing uses yet. The check still does when the agent stops, commits or pushes. A TypeScript game's `AGENTS.md` names the words Luau and roblox-ts keep for themselves, such as `next` and `string`, and the message about one says what to do. And `mise run test <filter>` that matches nothing names the nearest specs and end-to-end tests.
- ef193e8: Agents can no longer turn Baseplate's hooks off without asking you. The guard refuses a change to what starts them (`.agents/hooks/run` and its Windows twins, and Baseplate's `.githooks/pre-commit`), and a change of an agent tool's settings that takes one of them out or sets `disableAllHooks` or its like. Adding hooks and permissions stays allowed, and so do your own files in those folders. When a command changes the hooks or `.baseplate/tooling/` in a way the guard can't see beforehand, such as from a Python script, the agent is told to undo it.
- 8d7a0d2: In a roblox-ts game, two files that import each other now fail the check. The rule for it, `import-x/no-cycle`, was on but only followed `.js` files. A game that has its own `eslint.config.ts` adds `"import-x/extensions": [".ts", ".tsx"]` to its `settings`.
  
  Linting is faster too: the rule that keeps server and client code apart no longer works out its folders again for every file, and `no-unsafe-enum-assignment` is off. It was among the slowest rules and only looks at TypeScript's own `enum`, not Roblox's; turn it on in `eslint.config.ts` if your game has any. All of a game of 700 files takes 11.6 seconds to lint where it took 13.1.
- f3f3fb3: In a TypeScript game, the check lints files that only import something you changed with just the rules that this can matter to, up to a fifth less work for it when much of the game imports that. And an unused name is reported again when a folder above the game has `.d.` in its name, such as a home folder `a.d.smith`: ESLint took every file there for a declaration file, so the check passed there and failed in CI.
- 5ca5c4a: A big game's specs are divided over the engines by how much work each one is, not by name, so the time they take no longer jumps about when you add, remove or rename one. The first run in a clone still divides them by name; it notes what each spec costs, for every worktree. How many engines run also follows that work, so a few heavy specs are shared too. In a game with 66 spec files, `mise run test` takes 6 seconds where it took 7 to 10.
- b192626: The `write-tests` skill says which tests to keep, where it only said how to write them, so agents added one for almost every module. A new test stays only when it catches a realistic mistake that nothing else does, and one that players would notice or that touches something serious, such as saved data, purchases, or what the server must refuse. Agents show that a change works by playing it or with a throwaway test, and add a case to a test there is before they write a new one.

## 0.11.0

### Minor Changes

- 435cb77: `mise run lint <files>` lints some files or folders, or all your code without any, in well under a second for a few: the same linters, fixes and source rules as the hook after an edit. Agents called ESLint by hand for it, each in another way.
- 435cb77: `mise run play` can hold a finger down: `press`, `move` over some seconds and `release` are actions of their own, with pictures and waits between them, where `drag` does all three at once. `mise run doc play` is a new page with examples: starting with a given save, changing the game's state, a held finger, several pictures of one movement.
- 435cb77: `mise run render --script build/look.luau` pictures what a small script builds with your game's own modules, a model or an effect, from four sides in one image, without playing until it shows up. With `--moments 6` it shows six moments of how that moves. A starter game whose map stays in Studio (`--managed partial`) has `mise run render` now too.

### Patch Changes

- c4feaa4: `mise run check` in a TypeScript game no longer looks again at what can't have changed. A file that passed ESLint and the editor's type check, and a UI story that ran clean, are left out until the file, something it imports, however far, or the game's setup changes; its last line says how many files were looked at. Worktrees of one repository share what passed. CI and `mise run check --all` still look at everything. In a game of 730 files, linting after a change to one screen takes 7 seconds of processor time where it took 38.
- 3660927: A machine keeps at most one ESLint server for every 3 GB of its memory, and no fewer than two. Each worktree of a TypeScript game has one for ten minutes after an edit, of about half a gigabyte, so forty agents could fill the memory with them. The one used longest ago now makes room for a new one.
- 435cb77: The hooks after an edit say less that isn't so. A generated file that a command wrote along the way no longer counts as the agent's own edit, only one the command names. A skill counts as read however the agent read it, also several in one command; one read before a compaction is still named again. In TypeScript, a reserved name is reported once, not by the compiler and ESLint both, and so are the unsafe values on a line whose type is already an error.
- b7728a2: The hook after an edit answers sooner in a TypeScript game, and uses less of the processor. The ESLint server that it keeps for the next edit ended after every edit the hook type-checks, because the compile writes `flamework.build`, and after every edit to a second file. It now stays through what the tools write, and takes in changes to other files. In a game of 730 files, the hook after a second edit takes about half the time it did.
- 5e17b7b: CI no longer checks a pull request that only changes Markdown, and the docs say how to publish when a private repository has used up its Actions minutes.
- 435cb77: When a hook stops `npx`, it says what to run instead: `mise x -- eslint src/a.ts` for `npx eslint src/a.ts`.
- ad6cf4a: The specs of a big game run in several engines at once, so the check waits less for them: one for every 20 specs and for every three cores of the machine, and at most four. Output, filters and exit codes stay as they are. In a game with 81 spec files on ten cores, that takes about half the time.

## 0.10.0

### Minor Changes

- e193623: Checks on one machine take turns: it runs one for every two cores, or for every 4 GB of memory if that is fewer, over all games and worktrees, and the others wait and say so. With many agents at work the checks slowed each other down until they ran into their time limits. A single check is as fast as before, and waiting doesn't count towards any limit. In one folder a check now always waits for the one before it; it gave up after five minutes and ran beside it.
- e193623: In TypeScript, the check fails when a module is missing from the built game. Sloptor 3.0.3 can lose the output of a file for good when the file is gone from disk for a moment while it compiles, and the check passed on a game that then waits for that module forever: it looked only at imports from another service, not at relative ones, which are about half. It now follows every import, says that your source is fine and which file to delete so everything compiles again, and starts the game long enough to notice one that waits for a module. `mise run play` and `mise run test` fail on it too. After `out/` lost files, `mise run check` runs again instead of answering that it passed already.
- e193623: A step of the check that runs out of time is reported as not finished, instead of as a failure of your code. On a busy machine a language server, the start of the game, a test or a UI story could reach its limit, and the check said it failed, often blaming a loop that wasn't there, so agents went to fix healthy code. The check now says that it didn't finish, that this says nothing about the code, and to run it again, and ends with exit code 124. A script that really loops is still a failure, with its line.
  
  When the check outlasts the hook that runs it before an agent finishes, it goes on in the background and the agent is told so, instead of "fix it".

### Patch Changes

- e193623: A commit of everything you changed no longer goes through git's stash. A commit that was stopped halfway left a "lint-staged automatic backup" there each time, and your new files were gone from the folder for a moment, under anything else that read them. A commit of a part still sets the rest aside, and puts it back when it is interrupted; if it is killed outright, the next commit says that your work is safe and how to put it back.
- e193623: When the hook after an agent's edit runs out of time, the hook of the next edit checks those files too. It said they weren't fully checked and then forgot them.
- e193623: `mise run play` puts all pictures of a run in one, `build/play/all.png`, so an agent can look at them in one go. It says once, not after every run, what it can't draw, such as the player's head, and says that the player falls only if nothing made ground for them by the end.

## 0.9.1

### Patch Changes

- 57f105a: `mise run upgrade` runs the newest release also when you upgraded within the last day. pnpm ran the version it had fetched then again, so a game could stop with "newer than this one", or miss the new release. A game on an earlier version can still meet this once: run `npx create-baseplate@latest upgrade` in it.

## 0.9.0

### Minor Changes

- 71f8d90: A folder the project file mounts as `ReplicatedStorage.Client` counts as client code: the check lets it use what only a client can, such as `UserInputService`, and refuses it what only the server has, and server code that imports it. It counted as shared, which was wrong both ways.
- ed8359c: Creating a game whose install fails exits with 1, and with `--json` says `"ok": false`, `"created": true` and the error, as a failed first commit and `adopt` already did. It said `"ok": true` with the error among the warnings. The game is still there, and the next steps finish it.
- e085895: The check no longer misses a remote that clients can send as often as they like because of how it is written. In roblox-ts it passed `Networking.createEvent<...>().createServer({})`, remotes typed in place or taken from another interface, and a `RemoteEvent` connected by hand; in Luau, a `createRemotes` not called as `Remo.createRemotes(...)`. Where it can't tell what clients send, it says how to write it, and a comment on the line above, `trusts-client: <why>`, lets one through that its handler checks itself.
- 9bbc12e: `mise run test` runs the specs and each end-to-end test side by side instead of one after another, so a game with many of them waits for the slowest, not for the sum. The report keeps its order. A script that loops without yielding is now named once, by its line in an end-to-end test and by the spec and test it ran in otherwise; before, the run was stopped after two minutes without a place.
- 00a2d43: `mise run upgrade` is easier to finish, and to undo:
  
  - Where you and Baseplate changed the same lines of a file such as `AGENTS.md`, `<file>.baseplate-new` is now the two merged, with conflict markers around only those lines. It was Baseplate's whole file, which left you to find what had changed.
  - Such a file no longer stops the upgrade before it installs anything. It installs, checks, and says at the end what is left to merge. A project that kept its own `AGENTS.md` when it adopted Baseplate can upgrade: it stopped there every time.
  - Whatever stops an upgrade, the way on is to run it again.
  - It doesn't start while a file it changes has edits you haven't committed, which `git` couldn't have told apart from its own.

### Patch Changes

- 8272466: Running `create-baseplate adopt` again to finish an adoption tells the files it wrote the first time from uncommitted work of yours: it names yours, and the `git add` it suggests takes its own files and none of yours, or says which hold both. What you did with the first run's files stays: a `.baseplate-new` you are merging is left as it is, one you merged and deleted doesn't return, and your edits of `mise.toml` aren't taken for a file that was there before.
- 9b8d163: In a project you adopt, `AGENTS.md` says once per side where its code runs, with the folders of that side, instead of once for each folder.
- 0d731b7: A game can be named after a word JavaScript objects have, such as `constructor`: creating one no longer crashes.
- b2ed75c: `mise run check` runs your UI stories without drawing them, which finds the same errors sooner: on a machine without a graphics card, drawing one story on Windows took ten seconds. `mise run ui` still makes the pictures.
- 59930b3: A game's `ci.yml` no longer installs Mesa's Vulkan driver: the check runs the UI stories without drawing them, so it needs no graphics driver.
- 64de21b: `create-baseplate create my-game`, `init`, `new` and `version` say which command you meant. They made games called `create`, `init`, `new` and `version`. A command typed with a capital, such as `Adopt`, does the same.
- 8af8ee6: `mise run dev` says so when Rojo crashes, as Rojo 7.7 does when a folder it serves is deleted, or renamed in a roblox-ts game, and what to run. In a game whose map Studio keeps (`--managed partial`), Rojo starts again by itself on the same port and you press Connect again, and a second game's `mise run dev` takes the next free port and says which, instead of stopping. Stopping it from outside, as an agent does with a background task, no longer leaves Rojo and the compiler running.
- a067ba0: In a big roblox-ts game, an edit made while a check runs no longer waits until the check has linted every file. In a game of 280 files, on a busy Mac, the edit's own problems came back in 3 to 5 seconds instead of 8 to 42.
- 4fb949a: The `editor` steps of the check give up on a language server when it says nothing for two minutes, not when it needs more than two minutes, so a busy machine no longer fails them.
- 35f35d7: The write-tests skill says how a Luau end-to-end test finds a remote: Remo keeps them inside its own package, not directly under `ReplicatedStorage`. And the starter's end-to-end test keeps working when you save a new field.
- 18362d9: Turning off a step of the check, letting more problems through or moving a pinned tool is the user's call in GitHub Copilot too, and in a Codex patch that names the file by its full path or adds it anew: before, the guard read none of these.
- 564c5b5: On a busy machine the hook that checks each edit answers before the agent's tool stops it after 30 seconds: it says what it found so far and that the rest isn't checked yet, where it used to say nothing, which an agent reads as no problems. ESLint keeps running for the next edit. And with several agents in one folder, one that only read is no longer sent back at its end for what another is still changing.
- 8272466: On Windows, the hooks that agent tools start in PowerShell (Cursor, Gemini CLI and Copilot) start in half a second, where the first one on a machine could take over ten.
- b50012e: `mise run ui --filter`, `mise run play` and the check keep the pictures of earlier runs: each removes only the ones it takes again. Before, rendering one story deleted the others' pictures while an agent was still going to look at them.
- 4e37f8f: `mise run upgrade` works in a checkout where git made the line endings CRLF, as it can on Windows in a project that adopted Baseplate. Every file Baseplate had changed came out as a clash from its first line to its last. They now merge as anywhere else, and each file keeps its line endings.
- 8a731ac: A new game's lint rules no longer contradict or repeat each other. In roblox-ts, a promise nobody waits for is no longer answered with `void`, which another rule refuses, and `throw "message"` and `reject("message")` pass: the rules against them asked for an `Error`, which roblox-ts doesn't have. A React mistake, and in Luau an undefined name, a shadowed local or a repeated condition, is reported once instead of two or three times.
- d6ab68e: The map check names the first ten problems of each kind and counts the others, so a build script that ran twice no longer prints a line for every part.
- de01b6c: A Luau game whose installed packages miss one that `wally.toml` lists gets it back with the next task. `mise run install` said the packages were fine, and `mise run doctor` that everything was ready, while the game didn't start. Requiring a package that `wally.toml` doesn't list says to add it there.
- 1be70bf: Saving a new field no longer breaks the starter's own specs: they start from the default data, so a field you add is in it.
- 7e56116: When a roblox-ts game doesn't compile, the check no longer lists the unsafe values ESLint finds wherever a type is missing: it shows what the compiler reports and how many more there are. The compiler's banner is left out too.
- 99c8ed1: A project that kept its own `AGENTS.md` and deleted the `AGENTS.md.baseplate-new` beside it no longer gets a clash with each release that changes Baseplate's: a file with nothing of Baseplate's in it is left alone.
- 7a964ab: `mise run upgrade` no longer deletes your own skills. Where `.claude/skills` is a folder, as on Windows without the right to make links or in a project that had its own before it adopted Baseplate, an upgrade replaced the whole folder. It now changes only the files in it that are Baseplate's and that you didn't edit.
- 8e53132: `mise run play --help` no longer makes an agent think its pictures have no text because Studio isn't open: it says what a picture without text means. And where a picture lacks a private asset, or `mise run errors` a key, they name `mise run doc keys`, which every game has, instead of a `.env.example` an adopted one lacks.
- 8e2f2f2: `mise run play` says when nothing is under the player, so they fall: in a game whose map is in Studio, an agent took what the player couldn't reach for something the offline engine can't do.
- 75862a5: A new game's `README.md` no longer names a docs topic and editor snippets that don't exist, and in a game with several places it shows `mise run play` with the place's name.
- 94712e8: A roblox-ts game saves what changed in a player's data in the frame they leave. The save missed it: a purchase or a coin from that moment was gone when they came back. In a game you already have, add `store.flush();` as the first line of `document.beforeClose` in `player-data-service.ts`.
- 9a167f7: When luau-lsp, TypeScript's language server or r-interface stops halfway, the check and `mise run play` say so and how it ended, at once. They ended in `write EPIPE` with a stack trace, or waited two minutes first.
- 05ed7ae: When `mise run check` takes longer than the three minutes an agent tool gives the hook that runs it as the agent stops, the hook now stops the check, with everything it started, and tells the agent. The tool used to end the hook without a word, so the agent finished as if the check had passed, while the check ran on in the background.
- 4a577c1: `create-baseplate sync`, run on its own, says how to install the versions it moved. In a roblox-ts game it named only `mise run install`, which stopped on the lockfile that was still behind.
- a30901b: An empty Luau project's `AGENTS.md` adds Wally by pinning it in `mise.toml` and running `mise lock`: `mise use`, which it named before, is refused in a game, whose tools are locked. The docs say the same for Bedrock and any other tool.
- 5b72efe: Roblox's types for luau-lsp are fetched once on a machine instead of once in each game and worktree, so a roblox-ts game whose tools and packages are cached can be created without a network. Without one the first time, the message says why instead of `()`.
- ba3686b: `AGENTS.md` and the skills name `mise run upgrade` as what replaces Baseplate's tooling, and say that the check fails on a union in the map, not that it warns. `build-ui` no longer says that a story whose root is a `ScreenGui` draws nothing: it draws.
- 290390b: Two Luau games that install their Wally packages at once take turns. They failed on the index Wally shares between them, and the message blamed the network.
- ed8359c: Creating a game under `/mnt/c` or another Windows drive from WSL warns, before the install, that everything in it will be many times slower than in WSL's own folders.

## 0.8.0

### Minor Changes

- b06b6b8: `create-baseplate adopt` works for a roblox-ts project without a lockfile: it installed the packages with npm and then failed, looking for pnpm's lockfile. When an adoption's install fails, running `adopt` again now finishes it, in place of four commands to run by hand, and the error is printed once.
- fe87a65: `mise run check` is faster. On files it already passed on, it says so in half a second instead of running again; `mise run check --all` runs it all the same. A pass covers every file git tracks or would, the source and world files it ignores, the packages you have and the versions of the tools. When something did change, the step that opens your code as the editor does works while the type-check runs instead of after it: a new game's check went from 3.2 to 2.1 seconds in roblox-ts, and from 2.0 to 1.4 in Luau. Two checks in one folder take turns; before, one could fail on a place file the other was still writing.
- 7f7553e: An end-to-end test starts the whole game with `Context.StartGame()` and waits with `Context.WaitFor("the coins", check)`, and ends when its `Server` and `Client` have returned. A test no longer carries thirty lines that start scripts from their source, and its client runs the game's own client scripts, so it can check what the player's screen shows. Tests that start the scripts themselves and print `@done` keep working.
- 5ee43bc: A failure says what broke first, and says it once:
  
  - A failing spec is no longer cut off by the ones that passed. In a game with a few dozen specs, `mise run check` used to show only passing tests and leave the failure out.
  - An end-to-end test leads with the error that came first and where it is; what the other side gave up waiting for because of it is one line. The hint about physics shows only when the test touches or moves something.
  - A story that raises an error in React names the component's file and line.
  - A script that loops without yielding when the game starts is named by file and line, and the check stops there. It used to run the tests against the same loop too, for minutes.
  - A broken `*.project.json` or `.rbxm` is named, without a stack trace of the tooling.
- a54bfc6: The guard reads an agent's shell command as the shell does. Text a command writes or shows is no longer taken for a command, so a commit message, a heredoc or a `grep` may mention `.env` or `mise run publish`, and work in another repository's `.baseplate/` goes through. It now also sees what it missed: a command inside `bash -c`, `$(…)`, `xargs` or `find -exec`, a script piped to a shell, a file reached after `cd` or through a link, and hooks turned off with `git -c core.hooksPath`. It uses the folder Cursor and Gemini CLI name for a command, and in Copilot the hooks also run for the edit tools other models use (`apply_patch` and `str_replace_editor`).
- c75f826: Lay out your code as you like: every task now follows the project file, so a folder per feature, layers, or folders with names of your own (`code/ServerCode` on `ServerScriptService`) work without changing a setting. The check used to ask for `server/`, `client/` and `shared/`. It now fails on a file no mount holds, and on a `server/` folder that would be sent to clients or a `client/` folder that never leaves the server. A roblox-ts game's code can also sit outside `src/`, in whatever `rootDir` its `tsconfig.json` names.
- f20b5e5: Creating a game that is stopped halfway no longer leaves you guessing. Ctrl-C now also stops the install it started, which used to go on in the background, exits with 130 instead of 0, and prints the commands that finish the game. Creating or adopting in that folder again, and `create-baseplate doctor` in a fresh clone, name the command that finishes the setup; they said to run `mise run upgrade` or `mise trust`, or to move `mise.toml` out of the way.
- 23f108c: Studio 0.751 connects again. It refuses the local address rbx-forge 2.4.1 uses, so `mise run dev` and `mise run studio` opened a Studio without the game's code in it, after three minutes of waiting, and `mise run save` couldn't tell it to save. The tooling now patches rbx-forge to use the name `localhost`, which Studio allows, until a release of rbx-forge does so itself; `mise run studio` usually takes about ten seconds. `create-baseplate sync` brings it to a game you already have, followed by `mise run install`. The first `mise run dev` or `mise run studio` after it updates forge's plugins in Studio, which every project uses: bring your other games up to date too.
  
  A project that `create-baseplate adopt` set up keeps the pnpm in its `package.json` for its own packages, and `mise.toml` pins the one that installs Baseplate's tooling. If yours pins pnpm 10 or older there, set `pnpm = "12.28.0"` in `mise.toml` and run `mise lock` before `mise run install`, or the tooling won't install (`ERR_PNPM_LOCKFILE_CONFIG_MISMATCH`).

### Patch Changes

- 83afd34: `mise run play "click Claim"` also clicks a button that shows "Claim 25 coins", when it is the only one with that in its text.
- 40044c0: The guard and the edit hook, which run around every command and edit an agent makes, start in about half the time on macOS and Linux: they run the game's own Node directly instead of through `mise exec`, and start no git processes.
- b3f89f2: A tool that writes your project file, such as Rogen, works better with Baseplate. A feature folder you delete or move no longer comes back empty. After your agent writes the first file of a new folder, the edit hook sees where it runs, and says at once when it uses the wrong side's API. In roblox-ts, a file the project file mounts by itself gets its side's rules too. The FAQ says how to set Rogen up.
- c5656d3: What the hooks tell an agent names the cause and leaves out what follows from it. A syntax error is one line instead of nine, a missing import no longer brings a list of unsafe values, importing the game's own code by a path from the project's root says how to write it, and a failing spec shows only the suites that failed. In a Luau game, StyLua's syntax errors say what was expected, and the type checker's hints come along.
- 8c45f44: Claude Code reads what's in a model (`rbx-merge textconv`, which `AGENTS.md` tells it to use) without asking first, and a Luau game's `AGENTS.md` shows the one line that gives a remote its validators and throttle.
- f20b5e5: Creating a game without a network says so in two lines after 20 seconds, instead of printing 200 lines of mise's log after 70.
- 8e6e9b5: On Windows, the check no longer fails with `EEXIST: file already exists, symlink` in a new game whose folder has letters outside ASCII, when two of its steps linked to the folder at the same moment.
- e551ac7: The check names a script and a module that get the same name in the game, such as `Shop.server.luau` beside `Shop.luau`: before, luau-lsp called it a cyclic dependency, and in a roblox-ts game nothing said a word.
- 1966159: Creating a game installs its npm and Wally packages at the same time instead of one after the other.
- 3926781: `create-baseplate update` asks whether you meant `upgrade` instead of creating a game named `update`. The help is shorter, and what `create-baseplate doc` tells you to run can be run as printed.
- 1cbfcad: In a roblox-ts game, the check reads the `Flamework.addPathsGlob` and `addPaths` calls in your entry scripts to find a service or controller that never starts, instead of assuming the starter's file names. It now catches one those patterns miss, such as a controller in a `.tsx` file.
- c3a53d4: In a roblox-ts game, `mise run ui --story` takes the story's path however you write it: from `./`, in full, or with Windows' backslashes.
- b8dfbc9: `mise run studio`, `mise run save` and `mise run studio:stop` say more of what happens:
  
  - `mise run studio` says how long opening takes, and passes on what rbx-forge warns of, such as a Studio it can't sync code into; before, it reported that all was well.
  - When you interrupt `mise run studio`, `mise run studio:stop` ends what it had started, instead of leaving it running as someone else's.
  - `mise run save` waits for the one sync a save causes, where it ran a second beside it and could list changes that weren't there. When it can't save, it names the instance and property that stopped it, and what to use instead of an attribute that refers to an instance.
  - A save names a setting it can't read, such as the collision groups, and how to keep it; before, it was lost without a word.
  - Saving in Studio no longer adds an empty `SlimNormalizationData` to `world/`, and the first save in a new game no longer rewrites the numbers in `world/workspace.project.json`.
  - The skills say that Claude Code has Studio's tools as soon as you switch its MCP server on, without a restart.
- d94f721: `mise run test` also takes a spec's file or folder (`mise run test src/server/coins/Payout.spec.luau`), which matched nothing before. And an error in a script under `StarterCharacterScripts` or `StarterPack` names its source file.
- 7f9a9f1: In a game with several places, `mise run test projects/<place>/tests/e2e/<name>.luau` runs that test. Before, it ran nothing and passed.
- c03225f: On Windows, a game can sit in a folder whose path has letters such as é or ü (`C:\Users\Jürgen`): before, its first check failed because luau-lsp couldn't read the folder. The hooks that agent tools start in PowerShell (Cursor, Gemini CLI and Copilot) work in a UTF-8 console, where the guard let everything through and the edit and stop hooks said nothing. In a Luau game the edit hook reports type errors, and the tasks no longer print Node's `DEP0190` warning.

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
