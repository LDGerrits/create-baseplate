---
"create-baseplate": patch
---

`mise run test` no longer reports a pass when the specs ran out of simulated time before Jest was done. It fails, and names the spec and the test it was in. Tests that wait for minutes together now finish too: a run stops only when no test has started for a simulated minute.

`mise run where` prints a client file's path in the running game, under `Players.LocalPlayer.PlayerScripts`, along with the original in `StarterPlayerScripts`. `mise run play` refuses `client` code that requires the original, which loaded a second copy of the module that the game never used.

`mise run ui diff <ref>` compares with the UI as it was at that ref in TypeScript games too, where it always found no difference. For a story the ref doesn't have, it says so.

On Windows, the check no longer fails now and then in a folder whose path has letters outside ASCII, where two steps could make the same link at once.
