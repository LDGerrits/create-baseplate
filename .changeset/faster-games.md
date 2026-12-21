---
"create-baseplate": minor
---

Your agent can find what makes a game slow. `mise run cost` estimates what the map costs a phone to draw, names what costs most and lists changes that would cut it, and `--try <number>` shows what one of them saves and how the map looks after it. `mise run test --profile` and `mise run ui --story <path> --profile work,alloc` say where the script time went, on the client and the server, and a new `improve-performance` skill says how to use them. The `write-tests` skill now has the agent write a failing test before it fixes a bug.
