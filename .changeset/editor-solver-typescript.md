---
"create-baseplate": patch
---

The editor and the check now agree whatever your own VS Code settings say. A Luau game pins luau-lsp's type solver in `.vscode/settings.json` (the old one, as the check runs it: jest-lua's types reject every test under the new one), and its tooling's TypeScript files are typed in the editor through a `tsconfig.json` that references `tsconfig.node.json`. Both templates use TypeScript 5.9, the version VS Code runs by default, so `tsconfig.json` needs no `ignoreDeprecations`, which TypeScript 5.9 rejects. `Button`, `Loader` and ProfileStore's `PlayerDataService` are also clean under the new solver.
