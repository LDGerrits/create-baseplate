---
"create-baseplate": patch
---

`mise run studio`, `mise run save` and `mise run studio:stop` say more of what happens:

- `mise run studio` says how long opening takes, and passes on what rbx-forge warns of, such as a Studio it can't sync code into; before, it reported that all was well.
- When you interrupt `mise run studio`, `mise run studio:stop` ends what it had started, instead of leaving it running as someone else's.
- `mise run save` waits for the one sync a save causes, where it ran a second beside it and could list changes that weren't there. When it can't save, it names the instance and property that stopped it, and what to use instead of an attribute that refers to an instance.
- A save names a setting it can't read, such as the collision groups, and how to keep it; before, it was lost without a word.
- Saving in Studio no longer adds an empty `SlimNormalizationData` to `world/`, and the first save in a new game no longer rewrites the numbers in `world/workspace.project.json`.
- The skills say that Claude Code has Studio's tools as soon as you switch its MCP server on, without a restart.
