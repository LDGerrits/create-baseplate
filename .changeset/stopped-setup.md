---
"create-baseplate": minor
---

Creating a game that is stopped halfway no longer leaves you guessing. Ctrl-C now also stops the install it started, which used to go on in the background, exits with 130 instead of 0, and prints the commands that finish the game. Creating or adopting in that folder again, and `create-baseplate doctor` in a fresh clone, name the command that finishes the setup; they said to run `mise run upgrade` or `mise trust`, or to move `mise.toml` out of the way.
