---
"create-baseplate": patch
---

A Luau game whose installed packages miss one that `wally.toml` lists gets it back with the next task. `mise run install` said the packages were fine, and `mise run doctor` that everything was ready, while the game didn't start. Requiring a package that `wally.toml` doesn't list says to add it there.
