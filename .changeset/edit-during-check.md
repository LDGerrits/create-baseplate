---
"create-baseplate": patch
---

In a big roblox-ts game, an edit made while a check runs no longer waits until the check has linted every file. In a game of 280 files, on a busy Mac, the edit's own problems came back in 3 to 5 seconds instead of 8 to 42.
