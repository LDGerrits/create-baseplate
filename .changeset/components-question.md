---
"create-baseplate": minor
---

Components and Reflex in Luau:

- `--entities` is now `--components`: Flamework Components (`flamework`, TypeScript's default) or Jecs in a TypeScript game, and [Observers](https://sleitnick.github.io/RbxObservers/) (`observers`, Luau's default) or Jecs in a Luau game. A game recorded with the old name syncs under the new one.
- A Luau game with `--ui react` can choose Reflex for client state.
- The recommended setup shows that each question can also be left out, and lists what every game has in one line.
