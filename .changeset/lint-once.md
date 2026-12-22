---
"create-baseplate": patch
---

A new game's lint rules no longer contradict or repeat each other. In roblox-ts, a promise nobody waits for is no longer answered with `void`, which another rule refuses, and `throw "message"` and `reject("message")` pass: the rules against them asked for an `Error`, which roblox-ts doesn't have. A React mistake, and in Luau an undefined name, a shadowed local or a repeated condition, is reported once instead of two or three times.
