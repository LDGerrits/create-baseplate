---
"create-baseplate": patch
---

The game's tooling reads how the game was made (managed, places, assets) from `package.json` instead of having add-ons rewrite its scripts and hooks as text, and finds the game's folder from where it runs. Nothing changes in what a game does.
