---
"create-baseplate": patch
---

- A game's CI keeps Roblox's types for luau-lsp between runs, so a run no longer fails when GitHub doesn't serve them.
- Opening Studio leaves a file in `world/` as it was when only its notation would change, such as `{ "Tags": ["Coin"] }` to `["Coin"]`.
- `mise run test`, `play` and `ui` print their own help for `--help`, and `mise run test` takes the `--verbose` that agents add.
- The docs say what to run in each new git worktree, for tools with a setup script.
- `mise run play "click Buy"` presses a label whose button is a clear one laid over it, instead of calling it covered.
