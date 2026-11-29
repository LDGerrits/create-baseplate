---
title: World and Studio
description: The map as files, syncback, and driving Studio from an agent.
---

This page is about a game Rojo manages in full, the default. A game created with `--managed partial` keeps its world in Studio: see [When Studio keeps the world](#when-studio-keeps-the-world).

## The world

The map and lighting live in `world/` as files, apart from the code: a project file per service, which holds its settings (lighting, gravity), and an `.rbxm` per instance, as in Roblox's [fully managed](https://create.roblox.com/docs/projects/rojo/fully-managed) workflow: build one `Model` per area or asset and it is one file. Studio edits them, and syncback writes the edits back. A few classes, such as a `Sky` or a `Sound`, are a `.model.json` instead. Code reaches world instances through generated types, such as `Workspace.SpawnLocation`, so a missing part fails the compile.

[rbx-merge](https://github.com/kennethloeffler/rbx-merge) reads and merges the `.rbxm` files. `mise run install` sets up your clone, after which `git diff` shows a changed file as text, and `git merge` combines edits to different instances or properties; `rbx-merge textconv <file>` prints one file. GitHub can't show an `.rbxm`, so on a pull request CI writes each changed one, as rbx-merge's text before and after, to the check's job summary; a pull request that leaves the world alone gets no such section, and neither does a `--managed partial` game, which has no world files. When both sides changed the same property, rbx-merge writes a report under `.rbxmerge/` to choose a side in, and `rbx-merge resolve` applies it. Until a clone has run it, git treats the files as binary.

`world/` maps `Workspace`, `Lighting`, `ReplicatedStorage.Assets`, `ServerStorage`, `StarterGui`, `StarterPack`, `StarterPlayer` (its settings and `StarterCharacter`), `SoundService`, `Teams` and `MaterialService`. The code owns the rest of `ReplicatedStorage` (shared code and packages), `ServerScriptService` and `StarterPlayerScripts`; a service or folder can hold children from both, as `ReplicatedStorage` holds the packages and `Assets`. Put what clients need (tools, effects, UI templates) in `ReplicatedStorage.Assets`, what only the server needs in `ServerStorage`, and UI you design in Studio in `StarterGui`. Each direct child of a mapped service or folder is its own file, so their names must be unique: group what repeats in a `Model` or `Folder`, whose children may share names. `Workspace` streams (`StreamingEnabled`), so the client may not have a part yet: client code waits for it (`WaitForChild` with a timeout, or reacts to tagged instances), while server code indexes the world directly. Give a model the client must have whole the `ModelStreamingMode` `Atomic`, or `Persistent` to keep it always present.

The game is built from git, never edited in place: `mise run build` makes the place from the code and `world/`, and [publishing](/publishing/) does the same from a commit. An edit made in Studio and never synced back is lost on the next build.

- **Art.** Models from Studio's 3D Importer point to their meshes and textures by asset ID, so they stay small. A model that holds its own mesh data is a large blob in one property: keep it as its own `Model`, so the rest of the area merges around it. Open Cloud's place publishing doesn't update unions, so the check fails on one: export it (right-click > Export Selection) and import it as a `MeshPart`. It doesn't update `SurfaceAppearance` or wrap layers either, which the check only warns about: after a CI publish that changed one, check it in the published place, and if it didn't update, publish that version from Studio. Source art (`.fbx`, `.blend`, `.psd`) goes in Git LFS, which `.gitattributes` sets up: run `git lfs install` once per machine.
- **Many copies of one asset.** Keep the asset once, in `world/ServerStorage/`, and place tagged marker parts where it stands; a server service swaps each for a copy when the game starts, so changing the asset changes every copy. The `edit-world` skill describes it.
- **Terrain** is one blob that rbx-merge can't merge inside: one person changes it at a time.

`ror` renders the world to pictures without Studio, and compares two renders.

## Studio

`mise run dev` starts a session with [rbx-forge](https://github.com/christopher-buss/rbx-forge): the compiler on watch, Studio open on the world, and Rojo syncing the code in. `mise run sync` writes Studio's world edits into `world/`. An edit to `world/`'s files reaches a running Studio only through `forge restart`, which rebuilds the place: Rojo serves only the code, and its live sync can't set a MeshId, Terrain or unions anyway.

The loop never loses or reverts work silently. Before a rebuild, forge syncs back what Studio saved and `mise run sync` didn't; edits Studio holds unsaved are still lost, so sync first. When `world/` changed since the place was built (a pull or a branch switch), a sync merges what Studio changed into it, as git would, instead of writing the place's older copy over the pull: files only Studio changed are taken, files both changed merge (rbx-merge for `.rbxm`), and a conflict is listed with the steps to resolve it. It exits with an error even when the merge went through, so forge's own syncback doesn't undo it, and the place doesn't show the pulled changes until `forge restart`, which you run after the sync. Without git there is nothing to merge from, and it refuses. A sync also stops, and says why, when the saved place holds instances neither the code nor `world/` maps, which syncback would drop; it lists them, and you move them under a mapped folder or map their service in `world/default.project.json`.

Agents drive Studio through Roblox's Studio MCP server: playtest, read the output, simulate input and take screenshots. `mise run install` registers that server with the agent tools on your machine (Claude Code, Codex CLI, Cursor and Gemini CLI, those you have) when Roblox Studio is installed, under the name `Roblox_Studio`, in your own settings rather than in the game's files, since its command differs per OS. Switch on **Enable Studio as MCP server** under Assistant, Manage MCP Servers in Studio, and restart the agent. `BASEPLATE_NO_STUDIO_MCP=1` skips the registration. It runs on Windows, macOS and WSL, not in CI.

## When Studio keeps the world

With `--managed partial`, Studio owns the place and its world, as in Roblox's [partially managed](https://create.roblox.com/docs/projects/rojo/partially-managed) workflow, and files hold only the code. There is no `world/`, no `mise run sync` and no `edit-world` skill, and no world types: `Workspace.SpawnLocation` doesn't compile, and in Luau isn't in the sourcemap. Code reaches an instance of the world with `WaitForChild` or `FindFirstChild` and checks its class.

`mise run dev` compiles on save (TypeScript) and serves the code with Rogen, and opens nothing: open your place in Studio and press **Connect** in the Rojo plugin. Rojo overwrites the scripts Studio holds with the code; the map stays yours, and you save and publish it from Studio.

The check and the tests don't need the world: they build and run a place made of the code alone, so a spec or an end-to-end test creates the instances it uses. Agents see or change the map through the Studio MCP server, in the Studio you've opened (the `drive-studio` skill), and `forge up --studio` opens a place of the code alone for a playtest.
