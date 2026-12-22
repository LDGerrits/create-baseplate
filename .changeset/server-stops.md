---
"create-baseplate": patch
---

When luau-lsp, TypeScript's language server or r-interface stops halfway, the check and `mise run play` say so and how it ended, at once. They ended in `write EPIPE` with a stack trace, or waited two minutes first.
