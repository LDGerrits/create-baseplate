# Baseplate

Baseplate creates Roblox games, in Luau or roblox-ts, set up for coding agents: one check, hooks, skills, offline tests and UI stories. `CONTRIBUTING.md` has setup, the add-ons and the kit.

## Parts

- `cli/`: `create-baseplate`. `src/` is in layers, each importing only those below it (`test/layers.test.ts` enforces it): `base/`, `domain/`, `commands/` (one folder per command), `main.ts`.
- `cli/template/<language>/base/`: the starter game exactly as a user gets it, a complete project with its own `AGENTS.md` and `mise run check`. Work on it from inside that folder and follow its `AGENTS.md`. Its tooling lives in `.baseplate/tooling/`, which games don't edit and `sync` replaces whole.
- `cli/template/<language>/empty/`: the empty project (`--start empty`).
- `cli/template/<language>/extras/<question>/<choice>/`: one choice of a shape question (`--managed partial`). `--places multi` is code, in `cli/src/domain/places/`, and the files it uses.
- `cli/template/kit.json` (both languages) and `cli/template/<language>/kit.json`: which files of `base/` are the agent kit, and for which projects.
- `cli/template/shared/`: tooling, skills and settings both languages share. **Edit it here, never the copy in a base**, which git ignores: `node scripts/share.ts`, which the check, the build and the hooks run, writes the copies and fails on an edited one.
- `www/`: the docs site (Astro, Starlight). Pages are `www/src/content/docs/*.md`, listed in `www/src/sidebar.ts`; games get a copy for `mise run doc`. Write them from what the template actually does.

The two languages hold to the same standard, so a change to one template's machinery (tooling, skills, hooks, CI) usually belongs in the other too.

## Checking your work

- Root: `mise run check`. Tests that create whole games run only in CI or with `mise run check --games`.
- A template: `mise run check` in its `base/`.
- What a user gets: `mise run try <flags>` creates a game and runs its check, and fails on a code example (in `AGENTS.md`, a skill or the docs) that is in neither the game's code nor `cli/corpus/<language>/`; `--matrix` does every main variant. After changing a rule, a code example or the corpus, run `--corpus`, which runs the rules over the corpus.
- The Stop hook and the commit hook (`git config core.hooksPath .githooks`) run the checks that changed files need.

## Releases and updates

- A change to the CLI or a template needs a changeset (`pnpm changeset`), written for someone creating a game.
- Changesets collect in the "Version packages" pull request. Merging it is the release: once CI passes on `main`, `release.yml` publishes to npm. No other merge publishes.
- Renovate updates everything on Mondays, after a wait (two weeks for the templates' npm packages, which a game's pnpm requires), in one pull request that merges itself. rbx-forge and Wally updates get their own, which a person merges, and r-engine, r-interface and r-object share one; Rojo, jest-roblox and majors wait for a tick on the Dependency Dashboard issue.

## Writing

Template files are read by a game's developers and agents: a game has no `cli/`, and its name replaces `my-game`. Comments, commits and PRs are read by someone who never saw the conversation.
