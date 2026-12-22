# Baseplate

Baseplate creates Roblox games, in Luau or roblox-ts, set up for coding agents: one check, hooks, skills, offline tests and UI stories. `CONTRIBUTING.md` has setup, the kit and every add-on manifest field.

## Parts

- `cli/`: `create-baseplate`. `src/` is in layers, each importing only those below it (`test/layers.test.ts` enforces it): `base/`, `domain/`, `commands/` (one folder per command), `main.ts`.
- `cli/template/<language>/base/`: the starter game exactly as a user gets it, a complete project with its own `AGENTS.md` and `mise run check`. Work on it from inside that folder and follow its `AGENTS.md`. Its tooling lives in `.baseplate/tooling/`, which games don't edit and `sync` replaces whole.
- `cli/template/<language>/empty/`: the empty project (`--start empty`).
- `cli/template/<language>/extras/<question>/<choice>/`: one choice of a shape question (`--managed partial`). `--places multi` is code, in `cli/src/domain/places/`.
- `cli/template/kit.json`, then `cli/template/<language>/kit.json`: which files of `base/` are the agent kit, and for which projects; the first holds what both languages have alike. Creation writes the starter or the empty project, then the kit, then the add-ons.
- `cli/template/shared/`: tooling, skills and settings both languages share. `node scripts/share.ts` copies it into each base, where git ignores the copies; a line ending in `<!-- when: language=luau -->` (or `# when: language=luau`) reaches only that language's base. **Edit `shared/`, never a copy**: the script fails on an edited copy.
- `www/`: the docs site (Astro, Starlight). Pages are `www/src/content/docs/*.md`, listed in `www/src/sidebar.ts`; games get a copy for `mise run doc`. Write them from what the template actually does.

The two languages hold to the same standard, so a change to one template's machinery (tooling, skills, hooks, CI) usually belongs in the other too.

## Checking your work

- Root: `mise run check`. Tests that create whole games run only in CI or with `mise run check --games`.
- A template: `mise run check` in its `base/`.
- What a user gets: `mise run try <flags>` creates a game and runs its check; `--matrix` does every main variant, `--corpus` runs the template's rules over `cli/corpus/<language>/`. Run `--corpus` after changing a rule.
- Every code example an agent reads in a game (its `AGENTS.md`, skills, docs) must appear line for line in the game's code or the corpus; `mise run try` and CI fail on one that doesn't.
- The Stop hook and the commit hook (`git config core.hooksPath .githooks`) run the checks that changed files need.

## Releases and updates

- A change to the CLI or a template needs a changeset (`pnpm changeset`), written for someone creating a game.
- Changesets collect in the "Version packages" pull request. Merging it is the release: once CI passes on `main`, `release.yml` publishes to npm. No other merge publishes.
- Renovate updates everything on Mondays, after a wait (two weeks for the templates' npm packages, which a game's pnpm requires), in one pull request that merges itself. rbx-forge and Wally updates get their own, which a person merges; Rojo and majors wait for a tick on the Dependency Dashboard issue.

## Writing

Template files are read by a game's developers and agents: a game has no `cli/`, and its name replaces `my-game`. Comments, commits and PRs are read by someone who never saw the conversation.
