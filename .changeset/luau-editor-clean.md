---
"create-baseplate": patch
---

A new Luau game shows no problems in VS Code. The tooling's Lune scripts get Lune's types (`mise run generate` writes them to `.luau-lsp/lune`), their own type errors are fixed, the e2e tests no longer trip the type checker, and VS Code hides `.luau-lsp/`. The check now type-checks `tests/` and, when the tooling changed, the tooling's Luau, so these can't come back unnoticed. The TypeScript template's tooling scripts get the same types and fixes.
