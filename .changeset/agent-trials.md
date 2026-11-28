---
"create-baseplate": patch
---

Fixes from running coding agents on real tasks in created games:

- In a fresh clone or worktree, Claude Code's shell now has the game's tools on its PATH: the session hook trusts the project's `mise.toml` before reading its environment, so `rogen` and `ror` no longer fall through to another tool manager's shim.
- `mise run test -- 'shop|quest'` runs the tests of every pattern, not only the first; an unknown option prints one line rather than a stack trace.
- The edit hook no longer tells an agent to read a skill it just read from the shell, and words the reminder as one.
- The skills say that ree runs on simulated time, that damaging a Humanoid needs an engine spec, how to add a part in `world/` by hand, and how to require a `game/` system from the UI. The TypeScript UI skill shows the whole root, `ResetOnSpawn` and the React flags file included, and a component that subscribes to its controller rather than polling it.
- An add-on's section in `AGENTS.md` sits with the sections on the game's code, before releases.
- `mise run ui -- --story` renders each set of controls, actions or viewport into its own folder, so pictures of several states of a story no longer overwrite each other.
