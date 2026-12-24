---
"create-baseplate": patch
---

The hook after an edit answers sooner in a TypeScript game, and uses less of the processor. The ESLint server that it keeps for the next edit ended after every edit the hook type-checks, because the compile writes `flamework.build`, and after every edit to a second file. It now stays through what the tools write, and takes in changes to other files. In a game of 730 files, the hook after a second edit takes about half the time it did.
