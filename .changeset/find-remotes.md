---
"create-baseplate": patch
---

The write-tests skill says how a Luau end-to-end test finds a remote: Remo keeps them inside its own package, not directly under `ReplicatedStorage`. And the starter's end-to-end test keeps working when you save a new field.
