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

## Play and render

- `play` moves the character from the server for `touch`. Walked by its client, it fired `Touched` on the client and never on the server.
- `play` refuses a click a player couldn't make, and doesn't scroll by itself. Both would hide a problem the player does have.
- `render --script` keeps the map until the script has ended, since scripts read the ground.
- On WSL the window runs r-interface's Windows build. WSL has no Linux driver for the graphics card, and the emulated one is about ten times slower. Without a window, Linux is as fast.

## 3D models

- **three.js is the default and Blender the exception**, though Blender's result was a little better in a trial of both. three.js took under half the time, needs no installed program, and works in a cloud agent.
- **A model's script gets three.js handed to it** and imports nothing. So a game has no packages of its own for it, the versions follow Baseplate's, and three.js is installed only where a model is made. It's outside the tooling's pnpm workspace for that.
- **The build merges each child of the group into one mesh with vertex colors.** Written out as three.js has them, every box becomes an upload of its own, and Roblox doesn't promise to keep a material's plain color.
- **`render --model` draws a local copy with r-object.** A picture from three.js or Blender hides what Roblox does differently, such as leaving out vertex colors beside a normal map: a chest full of colored gems came out white.
- **`--studio` builds the model in Studio's memory** (`EditableMesh`, `EditableImage`), which is real Roblox without an upload. The task talks to Studio's MCP itself: through an agent's own tool call the vertices would pass through its context. The model isn't `Archivable`, because a save or a playtest keeps such parts but loses their meshes, which leaves blank blocks in the map.
- **What `--studio` can't show is what the 3D Importer makes of the file.** Studio takes the vertex colors as they are seen, while a `.glb` holds them linear, so the importer has to convert them.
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
