---
"create-baseplate": patch
---

In a new roblox-ts game, a story's picture at a phone's size shows the sizes a phone does. The starter's story now sits in `<RemProvider>`, and the `build-ui` skill says to do so; before, everything sized in rem came out almost half again too large. ESLint also accepts `for (const _ of $range(1, 3))`, the way to repeat something in roblox-ts. In a game you already have, wrap your stories the same way and add `"@typescript-eslint/no-unused-vars": ["error", { varsIgnorePattern: "^_$" }]` to `eslint.config.ts`.
