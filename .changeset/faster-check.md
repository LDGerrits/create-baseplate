---
"create-baseplate": patch
---

`mise run check` is faster in a Luau game: the editor step no longer waits for the type check or rewrites the sourcemap, and a game's check no longer runs the tooling's own steps when it has no tests for them, or reruns them when only a README changes.
