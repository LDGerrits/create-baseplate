---
"create-baseplate": patch
---

`create-baseplate adopt` no longer changes what is the project's without saying so:

- The tasks write the project's code as a game to `baseplate.game.project.json` and `baseplate.test.project.json`, so a `game.project.json` or `test.project.json` of its own is never written over or git-ignored, and its Rojo project file can have any name.
- The hooks and permissions of Claude Code, Codex, Cursor, Gemini CLI and Copilot are merged into the settings files the project has (its own entries stay first), so the guard works from the first session. A project's own `AGENTS.md` stays, and `mise run install` no longer fails over Baseplate's copy beside it.
- `AGENTS.md` is written after the first check, so it names the steps turned off; running `adopt` again on an adopted project changes nothing and points to `sync`.
- It reports each change to `package.json` (which keeps its keys, indentation and line endings), the lockfile, `.gitignore`, `tsconfig.json` (not changed where `extends` already limits `include`) and a merged settings file, and warns when `git add -A` would commit work that isn't committed yet. `.gitignore` lines are added once.
- In roblox-ts, `compile` is never turned off, so a project whose TypeScript doesn't compile fails the check until it does, and `adopt` prints the errors.
- The check fails when `baseplate.check.off` or `baseplate.rules` turns off more than the last commit's `package.json`, whichever tool wrote the file; the guard reads `node` as the command word, so it stops `node baselin?.ts` but not `grep baseline.ts`.
- `.claude/skills` is a link again, and `sync` turns an earlier adopt's unchanged copies into it. Projects adopted with the thin kit, `--tools-only` included, migrate on `sync`, keeping their own `[env]`, `[settings]`, install and build steps and any check step adopt didn't write. `AGENTS.md` names ESLint, StyLua and Selene only where the project has them.
