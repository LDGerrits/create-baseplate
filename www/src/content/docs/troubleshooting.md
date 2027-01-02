---
title: Troubleshooting
description: What to do when something doesn't work.
---

## Start with doctor

```sh
mise run doctor            # in a game: this machine, and the game's tools, packages, hooks, keys and Studio
npx create-baseplate doctor  # anywhere else: this machine
```

Each problem comes with the command that fixes it.

## Creating a game

- **npm ignores the flags.** `npm create` takes them as its own. Run it as `npx create-baseplate my-game --yes`.
- **It was stopped, or a download failed.** `npx create-baseplate setup` in its folder finishes it.
- **"git doesn't know your name and email".** The next steps it prints set them and make the commit.
- **The first commit failed.** The game is created but not committed, because its check failed. Fix what it printed, then commit.
- **"The game's own would replace README.md …".** A game starts in an empty folder or a fresh clone, and replaces its `README.md`, `.gitignore` and `.gitattributes`, so git must have those as they are. Commit them first, or move them out.
- **"The game is inside the git repo at …".** A folder above it is a git repository, so the game is part of that one and makes no commit of its own. To give it a repo of its own, create it somewhere else.

## Tools and packages

- **A command isn't found, such as `forge`.** Run it as `mise x -- forge …`, or turn on mise's activation in your shell.
- **"… is not in the lockfile".** `mise use` can't add a tool to a game. Write it under `[tools]` in `mise.toml`, then run `mise lock` and `mise install`, and commit both files.
- **pnpm refuses a version.** It only installs versions at least two weeks old. Pick an older one.

## Pictures and Studio

- **Pictures have no text, or the character moves without animation.** Both come from Studio's files, so install Studio. For the text alone, a copy of its `content` folder is enough: set `R_INTERFACE_ROBLOX_CONTENT` to it.
- **Your own images and meshes are missing.** Set `ROBLOX_ASSET_DELIVERY_API_KEY` ([Keys](/keys/)).
- **"No native GPU or software WGPU adapter is available".** On Linux without a GPU, install Mesa: `sudo apt-get install mesa-vulkan-drivers`.
- **`mise run dev` asks for a place.** A game with several places needs one named: `mise run dev lobby`.

## Windows and WSL

- **Claude Code's commands and edits are all blocked on Windows.** Its hooks run in Git Bash, which comes with [Git for Windows](https://git-scm.com/download/win). Install that.
- **Each task and hook is slow in WSL.** The game is under `/mnt/c`. Move it to WSL's own folders, such as `~/games`.
