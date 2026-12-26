---
title: How agents work in it
description: What your agent reads, the check it runs, the hooks that keep it on track, and its skills.
---

Baseplate works with Claude Code, Codex, Cursor, GitHub Copilot and Gemini CLI. Any other agent that reads `AGENTS.md` and runs shell commands works too.

## AGENTS.md

Every game has an `AGENTS.md`, which every one of those tools reads. It holds what the code can't show: what the game is, what goes wrong without a warning, which skill to read before which work, where code goes. It also tells the agent where to look things up instead of guessing, since the Roblox API changes faster than any model's training.

It opens with a place for what your game is: who plays it, and what it never compromises on, such as your bar for quality. Fill it in, or ask your agent to: it is how every agent, yours or somebody else's, learns it.

## The check

`mise run check` formats, type-checks, lints, builds the place, starts the game, and runs the tests and the UI stories, in seconds. Each failure comes with what to do about it. In a TypeScript game it lints a file, and runs a spec or a story, only when the file, something it imports or the game's setup changed since it last passed, in this worktree or another; CI and `mise run check --all` look at everything.

It also catches the mistakes agents tend to make in Roblox games:

- Code on the wrong side, such as client code that reaches for `ServerStorage`.
- A remote that takes what clients send without checking it or limiting how often.
- Player data saved by hand instead of through the data library.
- A test that would never run, or a lint rule silenced without a reason.

## Hooks

The hooks run the check so the agent never has to remember to.

- **After each edit**, the file is formatted and its problems go straight back to the agent. What the hook has no time for, on a busy machine, it checks with the next edit.
- **Before the agent finishes**, the check runs. If it fails, the agent gets the errors and fixes them. If it takes longer than a hook may, it goes on in the background, and the agent hears that this is no failure.
- **Before a command or edit**, a guard stops what only you should decide: publishing, touching the live game's data, printing `.env`, skipping the check, or killing processes by name, which on a machine with several agents can hit another's. It tells the agent why, and what to do instead.
- **On every commit**, the check runs on what's being committed, whoever commits.
- **Before a push**, the whole check runs (`mise run check --all`) on exactly what's being pushed, unless it passed on that before. It can take a minute in a big game. In a TypeScript game, the check of a commit or a finished turn looks only at what a change can affect, and runs only the specs that import something that changed, however far; a test that breaks some other way, such as through the clock or what another spec left behind, stops the push. A push of only Markdown or tags, or one that deletes a branch, waits for nothing. You can skip it with `git push --no-verify`; agents can't.

So the check needs no GitHub Actions: CI repeats it on a clean machine, as a second opinion.

Codex and Gemini CLI run a project's hooks only once you approve them, and again after they change, as an upgrade can. In Codex, trust them with `/hooks`; Gemini CLI asks when it first sees them.

Turning a hook off is up to you too. The guard refuses an agent's change to the files that start the hooks, and one to its tool's settings that takes a Baseplate hook out or switches hooks off. If a script changes them anyway, the agent is told to undo it. Agents can still add hooks and permissions, and change your own files in `.githooks/`. To change how the hooks start, edit `.agents/hooks/run`, `.githooks/pre-commit` or `.githooks/pre-push` yourself; an upgrade keeps your changes.

The hooks are guard rails, not a sandbox. Keep your agent's own permissions narrow too.

## Skills

Skills hold what only some tasks need. The agent loads one when it works on that kind of file.

| Skill | For |
| --- | --- |
| `write-tests` | Which tests to keep, specs, end-to-end tests, and when a test needs the real engine |
| `save-and-sync` | Saved data, the state players see, and what clients and the server send each other |
| `build-ui` | Components and their stories, checked as pictures on any screen size |
| `edit-world` | The map and lighting: looking at it, and changing it in Studio or in files |
| `drive-studio` | Playtesting in real Studio |
| `improve-performance` | Finding what is slow in the code, the UI or the map, and measuring the fix |
| `upgrade` | Moving to a new version of Baseplate, and tool and package updates |

What your agent should know about one feature of your game can be a skill too, so that `AGENTS.md`, which it reads in every session, stays short. Put it in `.agents/skills/<name>/SKILL.md`, give it a row in `AGENTS.md`'s "Read first" table, and a rule in `.claude/rules/` with the feature's folders as its `paths`, as `build-ui.md` there has. Claude Code loads a rule only when its own file tools touch such a file, and agents mostly use the shell. So a hook reads the rules too, and tells the agent to read the skill the first time a shell command shows one of those files. Upgrades leave all three alone.

## Decisions

`AGENTS.md` also tells the agent what to write down, and where. How to work on one area goes in a skill. A lasting decision, with the other way you rejected and why, goes in a page in `docs/internals/`, so that the next agent doesn't propose it again. Both are rewritten when they change, and what a single change did stays in its commit or pull request.

## A leaner start in Claude Code

Every session of Claude Code begins by reading its own tools, also those a game seldom needs. In one game built with Baseplate, turning these off took a session's start from 50,000 tokens to 35,000. How much it saves you depends on what you have connected.

To try it, add to the game's `.claude/settings.json`:

```json
{
	"enableArtifact": false,
	"disableClaudeAiConnectors": true,
	"disableWorkflows": true
}
```

That turns off publishing pages as artifacts, the connectors of your claude.ai account and workflows of many agents. Tools can go one by one too, in the list `deny` under `permissions`, which is already there: that game added `CronCreate`, `CronDelete`, `CronList`, `ListAgents`, `NotebookEdit`, `ReportFindings` and `ScheduleWakeup`. Leave out what you use. Upgrades keep your choice.

## Several agents at once

Each agent can work in its own git worktree, with its own Studio session. A new worktree needs no setup: the first `mise run` task in it installs the packages. An agent that reads a package's types before that finds none, so if your tool runs a setup script in each new worktree, make it `mise trust -q && mise run install`: a few seconds. T3 Code has one in the project's scripts, Cursor in `.cursor/worktrees.json` and the Codex app in its local environments.

Checks take turns, so that many agents don't slow each other down until nothing finishes. Your machine runs one check for every two cores, or for every 4 GB of memory if that is fewer, over all your games and worktrees; the others say that they wait. In one folder, one check runs at a time. A step that still runs out of time is reported as not finished, which is neither a failure nor a pass.

Cloud agents in Claude Code, Cursor, Copilot and Codespaces set themselves up with `.agents/hooks/cloud-setup.sh`. In Codex cloud, make `bash .agents/hooks/cloud-setup.sh --force` the setup script. Cloud machines have no Studio, so their UI pictures have no text.
