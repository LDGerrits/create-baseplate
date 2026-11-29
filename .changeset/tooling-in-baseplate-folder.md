---
"create-baseplate": minor
---

A game's tooling (the scripts its mise tasks run, and the agent hooks' code) moves from `scripts/` and `.agents/hooks/` into `.baseplate/tooling/`, out of the way of the game's own files and agents' searches. Agents can read it but not edit it, `create-baseplate sync` now replaces it whole with each version, so fixes to the check and the Studio session reach existing games, and `.gitattributes` marks it generated. `.agents/hooks/run` stays as the one shim every agent tool calls.
