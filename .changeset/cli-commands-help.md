---
"create-baseplate": patch
---

A command typed one letter wrong (`create-baseplate adpot`) or `help` no longer creates a game in a folder of that name: it suggests the command, and `--help` lists `adopt`, `sync` and `doc`. `sync` outside a game says there's no game instead of creating one, `sync --help` and `doc --help` work, and `adopt` says what its check leaves out compared with a created game.
