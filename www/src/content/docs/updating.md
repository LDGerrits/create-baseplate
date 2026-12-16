---
title: Keeping it up to date
description: How a game gets new tool and package versions, and new versions of Baseplate's agent files.
---

## Tools and packages

Renovate proposes updates to every tool and package, two weeks after each release. Your game's CI checks each update before it merges. Turn it on by installing the [Renovate app](https://github.com/apps/renovate) on your repository.

## Baseplate itself

Baseplate improves its agent files (`AGENTS.md`, the skills, the hooks) and its tooling with each release. To move your game to the latest:

```sh
pnpm dlx create-baseplate@latest upgrade
```

It says what changed, merges the new files with your own edits, installs, and runs the check. Or ask your agent to update Baseplate, and its `upgrade` skill does it for you.

Where you and Baseplate changed the same lines, your file stays and Baseplate's goes beside it as `<file>.baseplate-new`. The check fails until you merge it and delete that file.

With Renovate, you don't need to run anything: it proposes the new version like any package, and a workflow does the merge on its branch. Without it, `mise run dev` and your agent tell you once a day when a new version is out.

The rest of the game is yours once created. Baseplate never changes your code.
