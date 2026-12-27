# The check and the tests

## What runs when

At an agent's stop and at a commit, the slow steps (lint, the editor's errors, specs and stories) look only at what the change can reach. The push checks everything, on exactly the commit that's pushed. That can miss a spec that fails through what another one left behind, which is why the push isn't narrowed, and why it isn't left to CI alone: private repositories pay for CI by the minute.

Luau and multi-place games always run in full. In Luau, a `require` of an instance path doesn't say for certain which file it means, and in a multi-place game one `tsconfig.json` isn't the whole game.

- **A pass is remembered as a git tree.** The stop looks up the tree of the files on disk, the commit that of the index, so a pass on disk can't vouch for something else that's staged. Only the check records a pass. Hooks used to conclude one from exit code 0, for a run whose files had changed halfway.
- **Checks take turns on a machine**, because eight at once took longer in total than the same eight in turns. Fewer turns was slower again, and pausing a running check made its time limits expire.
- **Out of time is "unfinished", with exit code 124, and never "failed".** Otherwise nobody can tell a busy machine from broken code.
- **The check is one Node program.** mise's own dependencies between tasks mix the output of parallel steps, and a shell script wouldn't run on Windows.
- **Generators write only what changed.** Rewriting a file with the same text restarts the ESLint server and the language server.
- **A step without its config fails in a starter**, or deleting `selene.toml` would pass. In an adopted or empty project it's skipped, as that chooses its own tools.

## Lint

ESLint stays. Two faster linters were tried and measured:

- **oxlint** can't run the roblox-ts rules that need types, so ESLint still loads the whole program and little is gained.
- **Rslint** can replace ESLint for a third less work, but takes far longer for one edited file, which is what an agent waits for. It also ignores an unknown rule without a word. Look again when it reports unused disable comments and has the missing rules.

What isn't obvious in the setup:

- ESLint runs on one thread, in small groups of files, so that an edit made during a check waits for one group and not for all of them. Its own workers took four times the memory. Its cache isn't safe here, because typed rules depend on other files.
- The server watches for changed files itself. typescript-eslint doesn't, so a server that keeps running answers from old types. `eslint_d` can't hold back the fixes we don't want on an edit.
- `import-x/no-cycle` does nothing unless `import-x/extensions` lists `.ts` and `.tsx`. There's no error.
- Import zones are plain folders. A glob is compiled again for each file.
- typescript-eslint takes any path with `.d.` in it for a declaration file, including the folder above the game. The server hides the root from it.
- `lua-truthiness` is off because `strict-boolean-expressions` reports the same lines. `set-state-in-effect` is off because its fix needs React 18.
- An API on the wrong side is mostly matched by the member's name, so `const P = Players` doesn't get around it. Only where that name is too common, as with `HttpService`, does the object's name count. Matching by type was too slow for the edit hook.

## Engine APIs that a script shouldn't use

- **The list comes from the API dump that Roblox publishes with each Studio release**, and what to use instead from Roblox's docs. Roblox-Client-Tracker has the same dump, but no license. The list is written ahead, by `scripts/engine-apis.ts` on Renovate's branches, so that a check works offline and says the same for everyone.
- **Read-only properties are refused through the types and not by name.** `MeshId` can be set on a `SpecialMesh` and not on a `MeshPart`. luau-lsp's types let a script set them, so `luau-types.ts` marks them; roblox-ts's types do already. Only Luau's new solver minds the mark, and the Luau game is on the old one ([starters](starters.md)), so `analyze.ts` has the new one look at just the files that may set such a property. On all files it would take longer than the type check itself.
- **Deprecated classes are refused only where a script creates one.** A map may still hold them, and code has to be able to find those.

## Tests

- **Specs are divided over engines by the work r-engine counts.** Time varies twofold on a busy machine. Dividing by name, which is what happens until there are counts, made a run slower after light specs were removed. Many small groups are slower too: each engine loads the game's code again.
- **Specs may read `Source`, end-to-end tests may not.** Jest needs that right. End-to-end tests run as a game script does, so they meet the refusals a live server gives.
- **An end-to-end test calls `StartGame()` itself**, since it may have to prepare the world first.
- **The time limit of an end-to-end test is long, in simulated time.** That costs next to nothing in real time, and a short one misled agents.
- **Specs that run out of simulated time failed, and aren't "unfinished".** Simulated time is the same on every machine, so running them again changes nothing. r-engine ends such a run without an error, and what says that Jest ended is only its line of counts.
- **A run of specs ends once no test has started for a simulated minute**, and not at a limit on all of them, which a long suite would reach, and a stuck spec only after what the others left running had used up the real time. After the last test, that minute is for errors in what the tests left running.
- **`boot` is skipped for partly managed and adopted games**, whose correct code can fail without the world in Studio.
- **Stories run without being drawn.** Drawing found nothing more, and is slow without a graphics card. It also means a game's CI needs no Mesa.
- **Old compiled output is reported and not repaired.** Deleting all of `out/` crashes a Rojo that serves it.
- **The `editor` step asks the real language servers**, with the game's own VS Code settings. `tsc` and `luau-lsp analyze` use other options, so games passed while the editor showed errors.

## This repository

- A code example in the docs is checked in a created game and not in the template, because creating one can rewrite it. Put its fence at the start of a line: an indented one isn't found, so it isn't checked.
- `check-empty` makes its projects inside this repository, where pnpm applies our workspace settings. The CLI's own tests use a temporary folder and catch what that hides.
- When the index differs from the disk, the commit hook's root check runs on an exported copy of it, as stashing would put someone's work at risk. A change in a base goes through that game's own commit hook, which does stash.
- Tests that create games skip themselves with `needGames()`. Picking them by file or text missed games that are made in a loop.
- On the oldest Node, our scripts do nothing and still pass, because `import.meta.main` is missing there. That job runs only the CLI and its tests on it.
