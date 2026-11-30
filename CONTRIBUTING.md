# Contributing

Thanks for helping. [AGENTS.md](AGENTS.md) explains the repo's parts and how to check your work, for people and agents alike; read it first.

- **Set up:** install [mise](https://mise.jdx.dev/getting-started.html), then `mise install`, `pnpm install` and `git config core.hooksPath .githooks`, which turns on the commit hook.
- **Check:** `mise run check` at the root; in `cli/template/<language>/base`, its own `mise run check`. The commit hook runs both as needed; don't skip it.
- **A rule or a skill example:** a rule the check enforces must accept the corpus of correct code in `cli/corpus/<language>/` (`mise run try -- --corpus`; CI runs it). When you add or tighten a rule, add to the corpus the legitimate code it must let through, such as a file that rightly opts out; a skill's code example must appear in a corpus file (`cli/test/corpus.test.ts`), so it passes the check and the formatter too.
- **Changesets:** a change to `cli/src` or `cli/template` needs one: `pnpm changeset`, pick the bump, and say what changed for someone creating a game. CI fails without it.
- **Bugs:** open an issue with your game's `.baseplate/project.json`; the template asks for the rest.

## A new add-on

Open an issue before you build one: say which library or tool, which question it answers, and why it's among the most used. Each choice is tested in many combinations and kept up to date, so the list stays short.

Add-ons belong to a language: a TypeScript choice and a Luau one are separate folders, each with the libraries and tools that language's developers use. A choice is a folder, `cli/template/<language>/extras/<question>/<choice>/`, holding:

- `addon.json`: the manifest, below.
- `AGENTS.md`: its section for the game's `AGENTS.md`, starting with a `## ` heading; it goes with the sections on the game's code, before "Releases and updates".
- `files/`: copied over the game, in place. An add-on that is only packages and an `AGENTS.md` section has none.
- `mise.toml` (a tool only): its pinned tools, added to the game's `[tools]`. A task, and the script it runs, belong to the kit (below), not to an add-on.

A new question, or a choice of an existing one, also goes in its language's list in `addOnsByLanguage` in `cli/src/domain/add-ons/questions.ts` (its flag, question, choices with label and hint, default and whether it allows `none`), in `www/src/content/docs/cli.md`, `add-ons.md` and `layout.md`, and in both READMEs; a test fails until the docs name it. CI creates games with every choice, alone and with the others, from that list.

### The manifest

| Field | Required | What |
| --- | --- | --- |
| `dependencies` | no | Packages to add, pinned to exact versions. TypeScript: npm packages for `package.json`'s `dependencies`, `{ "@rbxts/charm": "0.11.1" }`. Luau: Wally packages for `wally.toml`'s `[dependencies]`, by alias, `{ "Charm": "littensy/charm@=0.11.1" }`. |
| `serverDependencies` | no | Luau: Wally packages only the server loads, for `wally.toml`'s `[server-dependencies]`, such as ProfileStore. |
| `removeDependencies` | no | Packages the choice replaces, removed from `dependencies` or `devDependencies` (in Luau, by alias from any table of `wally.toml`). |
| `removeFiles` | no | Base files or folders the choice replaces or drops, deleted before `files/` is copied. |
| `replaceAgentsSection` | no | The heading of the game's `AGENTS.md` section that this choice's `AGENTS.md` replaces (`"UI"`), instead of adding a section. |
| `replaceText` | no | Exact edits to the game's files: `[{ "file": "mise.toml", "from": "…", "to": "…" }]`. The CLI fails if `from` isn't there, so a template change can't silently skip an edit. |
| `byUi` | no | What changes with the UI choice: `{ "vide": { "dependencies": {…}, "agents": "AGENTS.vide.md" } }` uses those dependencies in place of `dependencies`, and that file in place of `AGENTS.md`, when the game uses Vide. |
| `byManaged` | no | What changes with the managed question: `{ "partial": { "files": "files-partial", "agents": "AGENTS.partial.md" } }` copies that folder over `files/` and uses that file in place of `AGENTS.md` when Rojo manages only the code. |
| `conflicts` | no | Choices of other questions this one can't go with, and why: `{ "ui": { "vide": "Reflex has no Vide binding: with --ui vide, choose --state charm or none." } }`. The CLI refuses the pair with that message, the prompts hide it, and CI leaves it out. |

The managed question's `partial` choice is the one add-on that changes the others: it is applied last, so its `replaceText` sees the game as the other add-ons left it, and an add-on whose files or notes name the world gives `byManaged` a variant. `--places multi` takes a variant of its notes (`AGENTS.partial.md`, `README-layout.partial.md`) and skips the world in `multi-place-typescript.ts` and `multi-place-luau.ts` too.

Pin packages in `addon.json` and tools in the add-on's `mise.toml`, where Renovate finds them; Renovate reads Wally pins (`@=`) from Wally's registry. An npm package in a template waits two weeks, as a created game's pnpm requires; one that must skip the wait goes in both `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` and Renovate's rule.

An add-on doesn't change `.baseplate/tooling/`: the tooling is one artifact per language that `create-baseplate sync` replaces whole, so it reads what the game has (`.baseplate/project.json` and its files, through `hooks/game.ts`) and switches itself. A task or script for a choice goes in the template's tooling with a condition in `kit.json`.

### The kit

`cli/template/<language>/kit.json` says which files of `base/` are the agent kit (the tooling and its tasks, the hooks' shim, each agent tool's settings, the skills and their rule files, CI); every other file of `base/` is the starter. The CLI writes the starter, then the kit the game qualifies for, then the add-ons, so sync can bring a game's kit up to date, and take out what it no longer qualifies for, without the add-ons.

- `entries`: `{ "name", "paths", "tasks", "from", "when" }`. `paths` are files or folders of `base/`; the entry with the longest path covering a file decides, so an entry can switch off part of a folder another one brings, and of two entries listing the same path the one whose `when` holds does (the skills and forge's config differ where Studio keeps the map). `tasks` are tasks of `.baseplate/tooling/tasks.toml` that exist only where `when` holds. `from` is a folder of the language's template (`extras/managed/partial/files`) that holds the entry's files in place of `base/`. Without `when` an entry always applies.
- `edits`: `{ "when", "file", "from", "to" }`, exact text to replace in a kit file once written, failing if `from` is gone.
- `tools` and `packages`: names of base's `mise.toml` tools and `package.json` devDependencies (versions stay there, where Renovate finds them) that a project made without its own, an empty one, gets. `packages` are the game's own, a roblox-ts project's compiler types and ESLint; a Luau base has no `package.json` and lists none. The kit's own npm packages (`rbx-forge`, Rogen, Biome, jest-roblox, `cross-spawn`, `lint-staged`, TypeScript for the tooling's type-check, and `typescript-language-server` in roblox-ts) are a pnpm workspace in `base/.baseplate/tooling`, one per language with one lockfile and its `pnpm-workspace.yaml`, which Renovate updates here and `create-baseplate sync` replaces in a game. Its `package.json` holds what every project runs (`rbx-forge`, `cross-spawn`, `lint-staged`, and `typescript-language-server` in roblox-ts); `packages/<group>/package.json` holds what only some projects use, and kit.json writes a group only where its condition holds: `biome` where the game has a `biome.json` (`tools.biome`), `rogen` where it has a `*.rogen.json` (`generator: rogen`), `starter` for a starter game (`starter`: TypeScript and the types that check the tooling, and jest-roblox). The install is the same `pnpm install --frozen-lockfile` everywhere and takes the groups the project has; the lockfile lists all of them. A group's binaries are on `mise.toml`'s `_.path`. Put a new package in the group of the steps that use it, or in a new group with an entry of its own; a root config file of the kit imports only their types.
- `when`: `{ "managed": "full", "tools.stylua": true }`. Each key is a field of the game's model (`gameModel` in `hooks/game.ts`) and every one must hold; a list of values accepts any. The model is made from the game's files as the kit is written, so it holds the starter and package.json's `baseplate` block but no generated files: a field read from the project file (`mounts`, `hasStories`) is empty then.

`cli/test/kit.test.ts` fails when a path is missing from `base/`, is the starter's, or a condition names no model field.

`cli/template/<language>/empty/` holds the files only the empty project (`--start empty`) has: a Rojo project in Rojo's standard layout, its configs, a README. Add a file there only when the kit or the first hour of a person's work uses it; the rest an empty project has is the kit, composed from `base/`, and its `mise.toml`, `package.json` and `mise.lock` come from the lists in `kit.json` at base's versions (the lock is base's, cut to the tools the project pins, so Renovate's lock workflows keep it current). `scripts/check-empty.ts` makes an empty project of each language with the CLI and runs its check; the Stop hook and the commit hook run it when `empty/`, `kit.json`, a kit file or the code that makes it (the CLI's kit, game, add-ons and agent-files code) changes, and CI creates one in every batch. `mise run try -- --matrix` makes them too.

A skill or rule file of the kit may carry markers of its own, with the same conditions: a line ending `<!-- when: starter=true -->`, or a block from a `<!-- when: … -->` line to a `<!-- end -->` line, is kept where the condition holds and the markers are stripped, in a starter's file too (`write-tests` marks out the starter's end-to-end and engine examples for a project with only Jest and specs). A condition may use `adopted`, `jestSpecs`, `hasJest`, `packageManager` and `compiler`; to give a skill to a project that has Jest, list its paths in a second entry with `when: { starter: false, jestSpecs: true }`, since a starter's model has no specs at compose time. A task or tool or package may be listed by several entries or names and stays where any of them holds.

`base/AGENTS.md` is written for the starter and marked for the empty project (`cli/src/domain/kit/agents.ts`): `<!-- kit -->` on the line after a `## ` heading makes the section the kit's (`<!-- kit when: managed=partial -->` where a condition holds); `<!-- when: starter=true -->` at the end of a line keeps that line where the condition holds, in a starter's file too, so a line can have a variant for each case; a section without a marker is the starter's. The empty project's intro, "Where code goes" and "Tests" are written from its Rojo project. A condition names a field of the model, which a test checks; the starter's words (`features/`, `Rogen`, its libraries) stay out of the kit's sections, which a test checks too. The tasks are `tasks.toml`'s tables (`[check]`, `["test:engine"]`), which `mise.toml` includes; a game's own task of the same name in `mise.toml` takes precedence.

Develop the add-on in a game created by the CLI (`pnpm --filter create-baseplate build`, then `BASEPLATE_TOOLING_TESTS=1 node cli/dist/index.js <folder> --language <language> --<question> <choice>`, which keeps the hooks' and scripts' own tests in the game), where its check runs, and copy the files back. Add a test to `cli/test/create.test.ts` that creates a game with it.
