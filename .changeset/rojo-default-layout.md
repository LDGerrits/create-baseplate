---
"create-baseplate": minor
---

A starter game's code is laid out in Rojo's standard folders by default: `src/server`, `src/client` and `src/shared`, with the four layers inside each, and a `default.project.json` you edit by hand, so a file's path on disk is its path in the game. `--layout rogen` keeps the by-feature folders and Rogen. The prompt offers Rojo's layout first, and `--places multi` takes Rogen's layout without asking, since several places are laid out by feature (`--layout rojo --places multi` is still refused). A game made before the question has Rogen's layout, and `create-baseplate sync` leaves it so.
