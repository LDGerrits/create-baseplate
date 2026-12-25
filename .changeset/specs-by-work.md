---
"create-baseplate": patch
---

A big game's specs are divided over the engines by how much work each one is, not by name, so the time they take no longer jumps about when you add, remove or rename one. The first run in a clone still divides them by name; it notes what each spec costs, for every worktree. How many engines run also follows that work, so a few heavy specs are shared too. In a game with 66 spec files, `mise run test` takes 6 seconds where it took 7 to 10.
