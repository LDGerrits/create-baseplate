---
"create-baseplate": minor
---

Tests:

- `mise run test -- shop` runs the specs and end-to-end tests whose path matches, `-t <name>` those whose name does. An end-to-end test gets 300 simulated seconds and its failure points at its line.
- ree and rur are at 0.17 and ror at 0.15. ree refuses a game script another script's `Source` in a play run, as Roblox does: an end-to-end test runs the server scripts it needs from `Context.ReadSource(script)` (`Server = function(Context)`); change your own end-to-end tests the same way.
- Each task that reads `.env` gets only its own keys, so the tests never see the publish key.
