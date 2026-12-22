---
"create-baseplate": patch
---

The check names a script and a module that get the same name in the game, such as `Shop.server.luau` beside `Shop.luau`: before, luau-lsp called it a cyclic dependency, and in a roblox-ts game nothing said a word.
