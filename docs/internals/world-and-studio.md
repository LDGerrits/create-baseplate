# The world, Studio and publishing

## The map

The map is in files by default, because only then can an agent build the real place in its own worktree, and end-to-end tests run on the real map. `--managed partial` stays for those who keep it in Studio, but isn't asked about.

Its models are stored as `.rbxm`. Readable JSON came first, but agents build through Studio and hardly ever in the text, and `.rbxm` is what Rojo writes by itself. The price is that comparing and merging needs rbx-merge.

- `StarterPlayer` is written out in `world/default.project.json`, unlike `Workspace`: Rojo doesn't allow a `$className` beside a `$path` to a project file. The code owns `StarterPlayerScripts`, so `ignoreTrees` has to keep listing it.
- `ChatVersion` is set there on purpose. Without it a place that Rojo built starts the old chat, which waits forever for something.
- `servePlaceIds` is left unset: a local build has place id 0, so the Rojo plugin would refuse it.
- `check-world` has no rule for floating parts or a missing `SpawnLocation`. Both are normal in a good game.

## Work in Studio is never lost silently

- `syncback.runOnStart` in rbx-forge means "on every save". forge also builds the place again each time it opens, which would drop what was saved but not synced, so the `open` hook syncs first.
- A save that has to merge a pull still exits with 0. forge can't be told to skip its own syncback, and a failure before it made every later save look failed. So the merged world is set aside and put back afterwards.
- A script that someone keeps in Studio stops the save with a message. One inside a folder that the code has too, such as `ServerScriptService.coins`, isn't noticed: the scan takes the whole folder for code.
- The session's stamp is a hash of `world/`'s files and not git's tree, because it has to count edits that aren't committed.
- Agents can't run forge's `up`, `down`, `open` and the like, because `forge down` also ends the session a person joined. The tasks remember who started it.

Rojo 7.7 crashes when a folder it serves is deleted. A newer one doesn't, but rbx-forge has to support its plugin first, which CI can't test. `dev` restarts Rojo only when it started Rojo itself: restarting it under forge leaves a process nobody owns.

## Pulling a place from Roblox

- **A pull is a three-way merge, with the place as the last pull saw it as the base.** Replacing the map was the first version. It deleted the UI when the building place held only a map, and with two building places each undid the other. Letting the user list what each place may change was the other way, but that is settings to get right before the first pull.
- **A first pull has no base, so it takes what the place has and deletes nothing.** The commit a place came from can't be told from the place, and guessing it wrong would undo work without anyone noticing.
- **The place's date only warns, at a first pull.** An older place surely lacks the newer commits, but a newer one may still be an edit of an old copy. So a pull never picks a side by date, or says that all is well.
- **The record holds blob IDs and not the files**, because git's history has nearly every one of them already. A merged file never was in the history, so its version from the place is kept beside the list. It is in `.baseplate/`, where agents can't write, and is committed, so everyone's next pull starts from the same base.
- **A file isn't remembered**, since its name doesn't say that it's a later copy of the same place, and taking another map for one would delete what that lacks.
- **The place ID isn't in a Rojo project file.** Rojo uses the IDs there to decide which place it connects to, and maps are often built in a place that never gets the code.
- **`world/` has to be committed first**, so that git is the way to undo a pull and it needs none of its own.
- **What nothing maps doesn't stop a pull, as it does a save.** The place on Roblox still has it, and old copies of the code are nearly always among it.
- **Repeated names go into a Folder in the pull, and stop a save.** Rojo can't write them where a project file maps the parent, and nearly every place built by hand has them. The pull changes only its own copy. A save would leave Studio's open place different from `world/`, so there whoever is building groups them. Renaming them instead (`Part2`) would tie each name to the order of the parts, and moving one would look like changing all.
- It takes a file as well as an ID, because the key that downloads a place can also change the account's assets, and not everyone wants to make one.

## Play and render

- `play` moves the character from the server for `touch`. Walked by its client, it fired `Touched` on the client and never on the server.
- `play` refuses a click a player couldn't make, and doesn't scroll by itself. Both would hide a problem the player does have.
- `play` refuses `client` code that requires from `StarterPlayerScripts`, and `where` prints the player's copy first. The original is a second module with a state of its own: calls on it do nothing in the game, without an error.
- `ui diff` compiles a roblox-ts game's ref in a temporary folder, and gives r-interface a commit on no branch that also holds `out/` and the project files, which the ref's own `generate:before` may write. r-interface takes today's file for one the ref lacks, so with the ref itself both pictures were today's. Installing the ref's packages too would take longer than all the rest, for the few diffs across an update.
- `render --script` keeps the map until the script has ended, since scripts read the ground.
- On WSL the window runs r-interface's Windows build. WSL has no Linux driver for the graphics card, and the emulated one is about ten times slower. Without a window, Linux is as fast.

## 3D models

- **three.js is the default and Blender the exception**, though Blender's result was a little better in a trial of both. three.js took under half the time, needs no installed program, and works in a cloud agent.
- **A model's script gets three.js handed to it** and imports nothing. So a game has no packages of its own for it, the versions follow Baseplate's, and three.js is installed only where a model is made. It's outside the tooling's pnpm workspace for that.
- **The build merges each child of the group into one mesh with vertex colors.** Written out as three.js has them, every box becomes an upload of its own, and Roblox doesn't promise to keep a material's plain color.
- **`mise run model` draws a local copy with r-object.** A picture from three.js or Blender hides what Roblox does differently, such as leaving out vertex colors beside a normal map: a chest full of colored gems came out white. It is a task of its own because `render` builds the game first, and a model needs a picture while the game's code is half done.
- **Models aren't shown in Studio before the import.** It can be done without an upload, with an `EditableMesh` made in Studio's memory. But r-object's picture agreed with it on shape, colors, textures and shadows in a fraction of the time, and neither shows what the 3D Importer makes of the file.
- **Agents don't upload.** It is permanent, moderated, and on the user's account.

## What r-engine lacks

We keep no list of what r-engine can't do, beyond the odd line where someone would trip over it. Such lists were out of date in weeks and kept agents from things that worked. r-engine names what it lacks when a test reaches it.

## Publishing

- **The built file is what's uploaded.** `rojo upload` builds again, so what's published isn't what was checked. The Assets API wants wider rights and polling, for nothing in return.
- **Building and publishing are separate steps in CI**, so pnpm and the compiler never run with the key in their environment. For the same reason `with-env.ts` gives a key only to the task that needs it: mise's own `.env` support gave it to every task.
- **On `main`, a game's CI has the commit in its concurrency group.** `publish.yml` needs a finished run for exactly the tagged commit, and in a shared group a newer run replaces one that waits.
- **Place ids are repository variables.** A job's `if` can't read an environment's, and that `if` skips a target that isn't set up.
- **`prod` accepts a skipped `stable`, but not a skipped `verify`**, so its condition names both.
- **The asset key isn't used in CI.** The right it needs to read assets can also change them.
- **Partly managed games skip the check on unions.** Open Cloud doesn't update a union when it publishes, but those games are published from Studio, which does.
