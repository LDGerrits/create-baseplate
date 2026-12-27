# Hooks and the guard

The guard keeps an agent from an accident. It isn't a sandbox: code an agent writes into a task still runs with that task's rights.

## Speaking up in time

- **A hook answers before the agent's tool stops it.** A hook that's killed says nothing, and an agent takes that for "no problems". The stop hook leaves its check running, so that the next one doesn't begin again. With a longer limit, every agent would wait it out.
- **The stop hook looks only at sessions that wrote files.** Before, it mostly held up agents that had changed nothing. Cursor's writes name no session and count for all.
- **It doesn't stop an agent twice for the same failure**, and at most as often in a row as Claude Code and Copilot allow.
- **Some problems wait until the stop.** An import that doesn't exist yet or a name that isn't used yet is usually solved by the next edit. For the same reason an edit doesn't get the `consistent-type-imports` fix. A missing package is reported at once.
- **Files written from the shell are checked afterwards.** Agents write many files with a heredoc, which the edit tools' hooks never see. Refusing that costs a turn for each file.

## What the guard decides

- **It reads a command as a shell does.** Matching words refused notes that only mentioned a command, and missed real ones. A quick filter in front of it was rejected, because it would be a second copy of the rules.
- **Every kill by name or pattern is refused**, however careful the loop around it. Telling a safe one apart takes a shell. `pgrep` alone is fine, since it's how you find the process id.
- **Every `open_cloud_invoke` is refused, also to read.** Its input isn't documented, so the guard can't tell a read from a write.
- **`execute_luau` is judged by names**, so code that goes through the game's own data module gets past it.
- **Making or buying assets in Studio is a rule in a skill and not a refusal.** A hook can't know whether the user asked for it.
- **In a settings file it protects only what starts the hooks**, by comparing the file before and after an edit, so the rest stays free to change. CI doesn't report such a change: after an upgrade nothing tells a person's edit from an agent's.
- **It refuses to delete or move a tool's config, not to edit one.**
- **Games can replace `check` in mise**, so the hooks run ours directly, and then the game's own.
- **Claude Code's own rules can't make an exception.** That's why each kind of `.env` is listed: `.env.*` would also hide `.env.example`, which agents should read.

## The agents' tools

- **A file in `.claude/rules/` points to a skill and doesn't `@`-import it.** An import loads the whole skill at the start of every session.
- **The hook names a skill that goes with a job at its first command or Studio call, and not at the start of a session.** Agents read those skills at the start by themselves. What they lose is what a summary leaves out: in the sessions of a real game, most that drove Studio after one never read the skill again. Naming everything right after a summary was the other way, but then nothing says yet which job goes on.
- **Cursor and Copilot run Claude Code's hooks as well as their own.** Claude's copy stands down when the payload is another tool's. It looks only at the top level, since a command can hold the same words.
- **The settings allow some tools both by name and as `mise x -- …`.** On Windows the session's hook can't set the path, so only the second form works there.

## Windows

- The script is called `run-windows.ps1`, with a `run.cmd` that starts it. Windows doesn't run a `.ps1` by default, and PowerShell would take a `run.ps1` over the `run.cmd`, so that the guard never ran.
- The payload is passed on as bytes. PowerShell 5.1 turns letters outside ASCII into `?`.
- Codex uses `mise run hook`, which finds the project from a subfolder. Without mise, it lets everything through.
- Git for Windows records scripts as not executable, so hooks wouldn't run in a clone on a Mac or Linux. The first commit and the commit hook set that right.
- luau-lsp can't work in a folder with letters outside ASCII, so it gets there through a junction.

## Git

- The commit hook stashes only for a partial commit, and leaves a stash it finds. Worktrees share the list, and git drops by position, so it could be another worktree's.
- `mise run install` sets `core.hooksPath` back to `.githooks` when it holds our folder's full path. Claude Code writes that on making a worktree, into the config all checkouts share, and each would then run the hooks of the main checkout's branch.
- The pre-push hook is ours and calls Git LFS's. LFS's own stops every push on a machine without LFS.
