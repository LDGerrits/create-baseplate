---
name: upgrade
description: Update the game's tools and packages, or bring its agent files and tooling up to a new create-baseplate version. Use when the user asks to update or upgrade Baseplate, and for a `.baseplate-new` file, a failing `agent-files` check, or a tool or package update.
---

# Upgrade

## A new create-baseplate

When the user asks to update Baseplate, or the session's notice says a newer create-baseplate is out:

1. With the working tree clean, so the upgrade is one diff, run `mise run upgrade`. When it stops, fix what it names (step 3) and run it again. It prints what changed in create-baseplate since the game's version, syncs the agent files and tooling, installs, runs `mise run check`, and then `mise run test --engine-specs`.
2. Tell the user in a few lines what changed that touches this game: new tasks, new rules, what the check now asks of the code, the tools and packages that moved and any that kept the game's own version. Leave out what doesn't.
3. Merge any `*.baseplate-new` file the sync left (below). A `kept <file>` line names an agent file this version dropped that the game had changed, such as a skill: agents still read it, so ask the user whether to delete it. Fix what the check flags; each failure names the file and the fix. Don't turn a rule off or record it as known to get past it, and ask before a fix that changes how the game plays.
4. `mise run test --engine-specs` runs each engine spec offline in the new r-engine. For each it says passes, suggest to the user that it become a plain spec (renamed from `.engine.spec` to `.spec`), so every check runs it; rename it when they agree, and keep it an engine spec if it no longer tests what it did in Roblox.
5. Show the user `git diff --stat` and commit the upgrade when they agree.

## Agent files (`.baseplate-new`)

`AGENTS.md`, the skills, the hooks and the agent tools' settings follow the create-baseplate version in `.baseplate/project.json`'s `version`. `mise run install` runs `create-baseplate sync` when the pin moved. Where the game's edit and the template's change touch the same lines, the game's file stays, and `<file>.baseplate-new` is the two merged, with conflict markers around those lines: the game's, the template's before, and the template's now. The check fails until it's gone. One without markers is the template's whole file, where the game had its own: take what fits into the game's, and delete it.

1. In each `*.baseplate-new`, settle the marked places: keep the game's own lines, and make in them the change between the template's two. When the two disagree about the same rule, the game's wins; when the template's text is plainly newer, such as a command or flag that was renamed, take it.
2. Move it over `<file>`, then run `mise run check`. Don't edit `.baseplate/agent-files.json`: the sync records what the template wrote.

`node .baseplate/tooling/scripts/agent-files.ts --check` says whether the files lag the pin or a clash is left, and changes nothing; `mise run install` brings them up to the pin.

## Versions

Each create-baseplate release pins tools and packages that were tested together. `mise run upgrade` moves each tool and package version the game left at Baseplate's to the new one, and keeps and names one the game changed; a tool or package the game added is left alone. The tools Baseplate's tooling runs (below) always move. The workflows' actions move with the workflows, which merge like the agent files. <!-- when: adopted=false -->
The game's tools and packages are its own: `mise run upgrade` leaves their versions alone. <!-- when: adopted=true -->

## Tools

A tool's pin in `mise.toml` is locked: `mise install` refuses a tool the lock doesn't list. The edit hook runs `mise lock` after each change to `mise.toml` (in a tool without hooks, run it yourself).

- **Rojo, Lune, luau-lsp, r-engine, r-interface, r-object and rbx-merge** are the tools Baseplate's tooling runs, pinned in `mise.toml` at the versions it was built for (`.baseplate/tooling/kit-tools.json`). They move with create-baseplate, not on their own: `create-baseplate sync` sets them to the new version's, the check fails on one moved by hand, and the guard won't let you move one. To move them, the user runs `mise run upgrade`, which syncs, installs and runs the check. <!-- when: starter=true -->
- **Rojo, Lune, luau-lsp** and the other tools Baseplate's tooling runs are pinned in `mise.toml` at the versions it was built for (`.baseplate/tooling/kit-tools.json`). They move with create-baseplate, not on their own: `create-baseplate sync` sets them to the new version's, the check fails on one moved by hand, and the guard won't let you move one. To move them, the user runs `mise run upgrade`, which syncs, installs and runs the check. <!-- when: starter=false, adopted=false -->
- **Rojo** is pinned to a version rbx-forge supports, because forge patches Rojo's Studio plugin. Before a Rojo update, check forge's release notes for support of the new version, and test `mise run dev`. <!-- when: adopted=true -->
- **rbx-forge, jest-roblox** and the other npm packages the kit runs are in `.baseplate/tooling` (`package.json`, and `packages/*/package.json` for what only some projects use) and its lockfile, which `create-baseplate sync` replaces with each create-baseplate release: don't bump them by hand. After a sync, run `mise run install` and `mise run check`.

## Packages

Wally packages are pinned in `wally.toml` and recorded in `wally.lock`; after changing one, run `mise run install`, which runs `wally install`, and commit the lock. Never edit `Packages/`, `ServerPackages/` or `DevPackages/`: Wally writes them. After an update, run `mise run check` and play the parts that use it. <!-- when: language=luau -->
`pnpm add <name>` (`-D` for tools) installs only versions published at least two weeks ago; when pnpm refuses one, pick an older version. After an update, run `mise run check` and play the parts that use it. <!-- when: language=typescript -->
