---
"create-baseplate": patch
---

Roblox's types for luau-lsp are fetched once on a machine instead of once in each game and worktree, so a roblox-ts game whose tools and packages are cached can be created without a network. Without one the first time, the message says why instead of `()`.
