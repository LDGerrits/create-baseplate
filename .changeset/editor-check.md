---
"create-baseplate": patch
---

The check opens every file in the language servers the editor runs, luau-lsp and TypeScript's, with the game's `.vscode/settings.json`, and fails on an error they show, so the editor shows a game clean when the check passes. Fixed what it found: the config files at the root (`rbx-forge.config.ts`, `jest.config.ts`, `eslint.config.ts`) had no project in the editor, so it reported missing modules and Node's types; the game's `tsconfig.json` now refers the editor to the tooling's, which a Luau game gets too. A multi-place Luau game's editor types every place's files, from one sourcemap of them all.
