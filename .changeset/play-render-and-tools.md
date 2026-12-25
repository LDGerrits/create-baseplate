---
"create-baseplate": patch
---

- `mise run render --script` with `--moments` no longer draws the whole map when the script waits, as requiring a game's client code can.
- In `mise run play`, a click or press on something scrolled out of view, cut off, off the screen or under another button now fails and says which, rather than pressing what is on top.
- A game's own TypeScript scripts can be checked with node's types: a `tools/tsconfig.json` that extends `.baseplate/tooling/tsconfig.node.json`.
- `mise run render -- --help` prints the help instead of crashing.
- The docs' examples for starting from a given save begin with a copy of a new player's data.
- `AGENTS.md` says less about when the hooks run, and no longer tells an agent without Studio not to read a skill that editing `world/` brings up.
