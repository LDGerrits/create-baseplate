# Contributing

Thanks for helping. [AGENTS.md](AGENTS.md) explains the repo's parts and how to check your work, for people and agents alike; read it first. [docs/internals](docs/internals) says why things are as they are, and what was tried and rejected.

- **Set up:** install [mise](https://mise.jdx.dev/getting-started.html), then `mise install` (which also copies `cli/template/shared/` into the bases), `pnpm install` and `git config core.hooksPath .githooks`, which turns on the commit hook. Don't skip the hook: it runs the checks that what you commit needs.
- **What both templates share:** edit it in `cli/template/shared/`. A line that differs by language ends in `<!-- when: language=luau -->` or `<!-- when: language=typescript -->` (`# when: language=…` in a file where `#` starts a comment), and only that language's copy has it, without the mark. `.gitattributes`, `.editorconfig` and `.env.example` stay in each base, alike.
- **A rule or a skill's example:** when you add or tighten a rule, add to `cli/corpus/<language>/` the correct code it must let through, such as a file that rightly opts out, and run `mise run try --corpus`. A code example that isn't in the game's own code goes in the corpus too, so it passes the check and the formatter. One that needs an add-on goes in `cli/corpus/<language>.<name>/`, whose `corpus.json` holds the flags of the game it is checked in.
- **Changesets:** a change to `cli/src` or `cli/template` needs one: `pnpm changeset`, pick the bump, and say what changed for someone creating a game.
- **Bugs:** open an issue with your game's `.baseplate/project.json`; the template asks for the rest.

## A library

The starter has one library for each part of a game (the UI, client state, player data), chosen for it, and no flag to pick another. A new library is a proposal to replace one, so open an issue first and say which, and why it's the better default. Its files, its section of `AGENTS.md`, its packages and the lockfile all go in `cli/template/<language>/base/`. An npm package waits two weeks, as a created game's pnpm requires; one that must skip the wait goes in both `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` and Renovate's rule.

## An add-on

What a user picks is the game's shape, `--places` and `--managed`: questions whose choices change the files a game has. The questions are in `cli/src/domain/add-ons/questions.ts`, with their flag, choices and default. `--places multi` is code, in `cli/src/domain/places/`, with its files in `extras/places/multi/`, and any other choice that changes something is a folder, `cli/template/<language>/extras/<question>/<choice>/`:

- `addon.json`: `removeFiles`, the base's files and folders it drops; `replaceAgentsSection`, the heading of the game's `AGENTS.md` section that its own replaces; and `replaceText`, exact edits to the game's files (`file`, `from`, `to`). A test or the creation of a game fails when a file or a text it names is gone from the base.
- `AGENTS.md`: that section, starting with its `## ` heading.
- `files/`: copied over the game.

They apply in the order of the questions, before the places are laid out. An add-on doesn't change `.baseplate/tooling/`, which an upgrade replaces whole: the tooling reads what the game has through its `lib/game.ts`, and a script or task for one choice gets a condition in `kit.json`.

A test fails until `www/src/content/docs/cli.md` names a new question and its choices, and CI creates a game of every combination of them.

Develop one in a game made by the CLI (`pnpm --filter create-baseplate build`, then `BASEPLATE_TOOLING_TESTS=1 node cli/dist/index.js <folder> --language <language> --<question> <choice>`, which keeps the tooling's own tests in the game), and copy the files back.

## The kit

`kit.json` says which files of `base/` are the agent kit; every other file is the starter's. The CLI writes the starter or the empty project, then the kit it qualifies for, then the add-ons. `create-baseplate upgrade` later merges the kit's files into a game, replaces the tooling, and takes out what the game no longer qualifies for.

- `entries`: files and folders (`paths`) and tasks of `.baseplate/tooling/tasks.toml` that a project gets where `when` holds. The entry with the longest path covering a file decides, so one entry can leave out part of a folder another brings; of two that list the same path, the one whose `when` holds does. `from` is a folder of the language's template that holds the files in place of `base/`.
- `edits`: exact text to replace in a kit file. With `through`, everything from `from` to the end of the first `through` after it goes: use it for a block that holds a version Renovate updates.
- `tools` and `packages`: what an empty project gets of base's `mise.toml` and `package.json`, at base's versions.
- `ownedTools`: the tools the tooling was built against. A game's pins of them move with each upgrade, and its check holds it to them. Every other pin moves only while it is still the version the game got (`cli/src/domain/kit/pins.ts`). An adopted project keeps all of its own.
- `when`: fields of the game's model (`GameModel` in the tooling's `lib/game.ts`) that must all hold; a list accepts any of its values. The kit is written before the places are laid out, so the model is a game with one place then.

The npm packages the kit runs are a pnpm workspace in `.baseplate/tooling`: `package.json` has what every project runs, and `packages/<group>/package.json` what only the projects of that group's entry do. Put a package in the group of the steps that use it. A root config file of the kit imports only their types.

A skill, a rule file or `base/AGENTS.md` can hold text for some projects only: a line ending in `<!-- when: starter=true -->`, or a block from such a line to `<!-- end -->`. In `base/AGENTS.md`, which is written for the starter, `<!-- kit -->` under a `## ` heading (or `<!-- kit when: managed=partial -->`) also gives that section to projects that aren't one; their intro, "Where code goes" and "Tests" are written in `cli/src/domain/kit/agents.ts`.

`cli/template/<language>/empty/` holds the files only an empty project has. Add one only when the kit or the first hour of a person's work uses it. `mise run check-empty` makes an empty project of each language and runs its check.
