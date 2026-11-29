---
"create-baseplate": patch
---

A new TypeScript game shows no problems in VS Code either. `tsconfig.json` references `tsconfig.node.json`, so the editor types the tooling scripts and config files with Node's types instead of flagging every import, and ESLint leaves the Node tooling to it. Luau in a TypeScript game is typed against the whole game: a `sourcemap.json` maps each hand-written `.luau` module in `src/` to its place, so `require(script.Parent.Other)` resolves, and VS Code's luau-lsp extension uses the same sourcemap and settings as the check, which now also type-checks `tests/` and the tooling's Luau.
