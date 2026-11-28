---
"create-baseplate": minor
---

A friendlier prompt, and a clearer recommended setup with more in it:

- It opens with a title, and asks its questions in plain words, without hints.
- It shows the recommended setup before you take it: each library and tool it adds, what else each question offers, and what every game has anyway. Take it in one answer, or choose each part.
- Choosing each part now offers every UI library. A TypeScript game used to show only React, because Reflex, the state default, had already ruled Vide out.
- Saving player data is recommended: ProfileStore in a Luau game, Lapis in a TypeScript one. `--data none` leaves it out.
- Asphalt is recommended when Rojo manages the whole place. With `--managed partial` it stays out, since you upload in Studio.
- Darklua and `--release` are gone. A game created with `--release darklua` keeps its files, but `create-baseplate sync` refuses it; one that answered none syncs as before.
- The prompt no longer asks whether to install now; `--no-install` still skips it.
