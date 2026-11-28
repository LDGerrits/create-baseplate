---
"create-baseplate": minor
---

A clearer recommended setup, with more in it:

- The prompt shows the recommended setup before you take it: each library and tool it adds, what else each question offers, and what every game has anyway. Take it in one answer, or customize the libraries, or the libraries and tools.
- Customizing now offers every UI library. A TypeScript game used to show only React, because Reflex, the state default, had already ruled Vide out.
- Saving player data is recommended: ProfileStore in a Luau game, Lapis in a TypeScript one. `--data none` leaves it out.
- Asphalt is recommended when Rojo manages the whole place. With `--managed partial` it stays out, since you upload in Studio.
- Darklua is no longer asked about; `--release darklua` still adds it.
- The prompt no longer asks whether to make a git repo and install now. Both happen unless `--no-git` or `--no-install` says otherwise.
