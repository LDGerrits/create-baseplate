# The CLI and the kit

Why games get their tooling the way they do, and what `sync`, `upgrade` and `adopt` rely on.

## The tooling is source in the game, not a package

`.baseplate/tooling/` is copied into each game as TypeScript that Node runs directly. An npm package would need a compile step, because Node doesn't strip types from files under `node_modules`. It would also give a Luau game a `package.json`, and hide the code from whoever wants to read why a check failed. The folder already behaves like a package: `sync` replaces it whole, the game's record holds its version, and the guard keeps agents out.

Its npm packages have their own lockfile in that folder. In the game's `package.json` they would force pnpm on an adopted Luau project, and mise's `npm:` backend doesn't lock what the packages themselves depend on. The lockfile lists `packages/starter` even for projects that don't have it: `--frozen-lockfile` accepts a missing workspace package, so one lockfile serves every project.

The versions of the tools the kit owns are in `kit-tools.json`, inside the tooling, and not in `project.json`, which agents may edit.

mise is the one toolchain, in both languages. Rokit was considered for Luau, but the hooks and the check run on Node there too, so a Luau game would need a second tool beside it.

## `shared/` is copied, and git ignores the copies

Symlinks break in a clone on Windows. Composing the shared files only when a game is made would leave a base that can't run its own check. Committed copies would show every change three times.

`scripts/share.ts` runs from mise's `postinstall` and not pnpm's, which pnpm skips when there is nothing to install. It keeps a record of what it wrote, because a pull brings a new `.gitignore` before the script has run, and the ignore list alone would leave old copies behind.

## Layers without interfaces

`cli/src` is in layers, but not every module has an interface that others are handed. That serves tests against fakes, and most of these tests run the real CLI. Only what a test can't have, such as another machine for `doctor`, is passed in.

An add-on changes a game's text with exact replacements, which fail when the base's text has moved. A copy of the whole file drifts without anyone noticing, so that is only for a file that differs throughout.

## What a game's agent reads

`AGENTS.md` is read in every session, so it has only what every task needs. How to work on one area is in a skill, which a rule with the area's folders brings up when an agent first looks at a file there. Pages in a `docs/` folder were the other way, but no agent's tool brings those up by itself. In a game, `docs/internals/` is for decisions, which matter when someone proposes something and not at each edit.

A test here fails when that file grows past its limit, since it grows one reasonable line at a time. Games don't get such a check: how much their own `AGENTS.md` says is their choice, like the names and structure the check once had rules for.

`save-and-sync` isn't in `kit.json`, so `sync` leaves it alone. It describes the starter's own code, which the game changes from its first day, and not Baseplate's tools.

## Upgrades

- **A game's own choice of a version stays**, apart from the tools the kit owns, and what does move is a set of versions tested together. Games had Renovate before. It needs a third party's access to a private repository.
- **The new version is recorded before any file is written.** Otherwise, when an upgrade stops halfway, the next run takes its own writes for the game's edits.
- **It refuses when a file that `sync` manages has uncommitted edits**, and leaves other changes alone. Merging into one mixes the two, and `git checkout` then loses the user's part.
- **A file the kit dropped but the game changed is kept and named**, since a merge can't tell a deliberate edit from a leftover.
- **`mise run upgrade` overrides pnpm twice.** `dlx` reuses the `latest` it cached for a day, and pnpm's own wait would refuse the release the notice has just announced.
- **Notices show in `dev`, `doctor` and at the start of an agent's session, never in the check**, which has to work offline and give the same answer twice. Their state is in git's common folder, which worktrees share. In the tooling's `node_modules` it made `doctor` think the packages were installed.

## Adopting a project

- **It never moves code into the starter's layout.** Where a file belongs takes a person's judgement.
- **From a saved place, it writes out only the services meant for code**, and lists the scripts it leaves elsewhere. Rojo's syncback needs unique names among the direct children of each service it maps, which `Workspace` in a real game hardly ever has.
- **The order matters:** tools, scripts from the place, kit, install, baseline, then `AGENTS.md`. The kit is composed from the project file, which a place doesn't have yet, and `AGENTS.md` names the steps the baseline recorded. The kit is rendered in a temporary folder, or it would write over the user's files.
- **It leaves out the kit's `pnpm-workspace.yaml`.** The two-week wait made a lockfile with newer packages fail to install.
- **Old problems are counted per file where a tool's output allows it.** The first version switched the whole step off, which let new problems in, and line numbers move. The price is that fixing one problem and adding another in the same file passes. Counts don't go down by themselves: a check that edits files surprises whoever commits next.
- **There is no task to record a new baseline**, because it would be an agent's way around the check.

## Smaller things that aren't accidents

- `setup` is a CLI command and not a mise task: a task can't start before mise and a current lockfile are there.
- Without a git identity the first commit is skipped. A made-up one would stay in the game's history.
- `doctor` runs the game's own `doctor.ts` and adds the machine's checks, so what a game should look like is known in one place.
- A game gets Biome from mise, since its npm package was more than half of what a project installed. mise keeps one copy for the whole machine. The editor gets mise's shim, because an install path has the version in it.
