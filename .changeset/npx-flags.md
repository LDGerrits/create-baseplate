---
"create-baseplate": patch
---

The docs give `npm create baseplate` to create a game, and `npx create-baseplate` wherever there are flags, such as `npx create-baseplate my-game --json`, so the flags no longer need a `--` in front. When `npm create` takes the flags for itself, the error now suggests the `npx` command.
