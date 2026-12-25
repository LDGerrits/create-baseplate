---
"create-baseplate": patch
---

In a roblox-ts game, two files that import each other now fail the check. The rule for it, `import-x/no-cycle`, was on but only followed `.js` files. A game that has its own `eslint.config.ts` adds `"import-x/extensions": [".ts", ".tsx"]` to its `settings`.

Linting is faster too: the rule that keeps server and client code apart no longer works out its folders again for every file, and `no-unsafe-enum-assignment` is off. It was among the slowest rules and only looks at TypeScript's own `enum`, not Roblox's; turn it on in `eslint.config.ts` if your game has any. All of a game of 700 files takes 11.6 seconds to lint where it took 13.1.
