---
"create-baseplate": minor
---

In TypeScript, the check fails when a module is missing from the built game. Sloptor 3.0.3 can lose the output of a file for good when the file is gone from disk for a moment while it compiles, and the check passed on a game that then waits for that module forever: it looked only at imports from another service, not at relative ones, which are about half. It now follows every import, says that your source is fine and which file to delete so everything compiles again, and starts the game long enough to notice one that waits for a module. `mise run play` and `mise run test` fail on it too. After `out/` lost files, `mise run check` runs again instead of answering that it passed already.
