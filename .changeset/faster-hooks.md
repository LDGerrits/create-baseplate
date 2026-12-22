---
"create-baseplate": patch
---

The guard and the edit hook, which run around every command and edit an agent makes, start in about half the time on macOS and Linux: they run the game's own Node directly instead of through `mise exec`, and start no git processes.
