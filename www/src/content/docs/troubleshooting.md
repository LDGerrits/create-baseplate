---
title: Troubleshooting
description: What goes wrong when setting up or running a game, and how to fix it.
---

## Start with doctor

When something doesn't work, or before creating a game, run the doctor:

```sh
pnpm dlx create-baseplate doctor     # this machine, and the game in the current folder
mise run doctor                      # in a game: its tools, packages, hook, keys and Studio
```

It prints one line per check, with the command that fixes each problem under it, and exits with 1 only when something fails; a warning means something limited, not broken. `--json` prints `{ "ok", "checks": [{ "id", "status", "message", "fix" }] }` for agents. See [the CLI](/cli/#checking-a-machine-and-a-game).

## Creating a game

- **`npm create` ignores the flags.** npm reads flags before a `--` as its own. Put them after it: `npm create baseplate@latest my-game -- --yes`. With pnpm, no `--` is needed.
- **"The game is inside the git repo at …".** A folder above the game is a git repository, often a home folder someone ran `git init` in. Create the game elsewhere, or run `git init` in the game's folder yourself.
- **"The first commit failed: Please tell me who you are".** git has no name and email yet: `git config --global user.name "…"` and `git config --global user.email "…"`, then commit.
- **The CLI exits with 1 and says the first commit failed.** The game is created but uncommitted: the commit hook ran the game's check and it failed. Read what the CLI printed, fix it, and run `git add --all && git commit --message "Initial commit from create-baseplate"` in the game's folder (`mise run check` shows the failure again).
- **"mise isn't installed".** Install it from [mise.jdx.dev](https://mise.jdx.dev/getting-started.html), then run the next steps the CLI printed.

## Tools and packages

- **A command isn't found, such as `forge` or `r-object`.** The game's tools are on the PATH only where your shell activates mise. Run them as `mise x -- r-object …`, or add mise's activation to your shell.
- **"… is not in the lockfile".** A tool's pin in `mise.toml` changed without `mise.lock`. Run `mise lock`, and commit `mise.lock`. An agent's edit hook runs it after each change to `mise.toml`.
- **"Regenerate the lockfile" from pnpm.** A `package.json` changed without its `pnpm-lock.yaml`: a roblox-ts game's own, or the kit's in `.baseplate/tooling` (which `create-baseplate sync` replaces, so a change there isn't yours to make). Run `mise exec -- pnpm install` (with `--dir .baseplate/tooling` for the kit's), and commit the lockfile.
- **pnpm refuses a package version.** It installs only versions published at least two weeks ago. Pick an older version.
- **A hook skipped the check and you want it to run.** The stop and commit hooks skip the check when it already passed on exactly the same files (the record is `check-passed` in the worktree's git folder, never committed). `mise run check` always runs; change a file, or delete that record, to make the hooks run it too.
- **An `eslint-server.ts` process is running.** In a TypeScript game, the edit hook starts it to keep ESLint loaded between edits; it stops itself after ten idle minutes. It is safe to kill, and `BASEPLATE_ESLINT_SERVER=0` keeps the hook from using it.

## Windows and WSL

- **Native Windows:** install mise (`winget install jdx.mise`) and [Git for Windows](https://git-scm.com/download/win). The tasks run in any terminal; the commit hook runs in Git's own shell.
- **WSL:** the game runs in WSL, Studio on Windows. `mise run ui` and `mise run test:engine` find the newest Windows Studio by themselves; `JEST_ROBLOX_STUDIO_PATH` and `JEST_ROBLOX_PLUGINS_DIR` in `.env` pick another (see [environment variables](/environment/)).

## Pictures and Studio

- **Story pictures have no text.** r-interface draws text with Studio's fonts. On macOS, or Linux without Studio, set `R_INTERFACE_ROBLOX_CONTENT` to Studio's `content` folder.
- **"r-interface sweep wrote no report" on Linux.** r-interface may be failing to start for lack of `libudev.so.1`, which a minimal container can leave out: `sudo apt-get install libudev1`.
- **"r-interface found no graphics adapter".** The machine has no GPU and no software renderer, so no story was rendered. On Linux, install Mesa's Vulkan driver: `sudo apt-get install mesa-vulkan-drivers`.
- **`mise run dev` asks for a place.** A multi-place game has several: name one, as in `mise run dev lobby`.
