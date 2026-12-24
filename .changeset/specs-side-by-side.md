---
"create-baseplate": patch
---

The specs of a big game run in several engines at once, so the check waits less for them: one for every 20 specs and for every three cores of the machine, and at most four. Output, filters and exit codes stay as they are. In a game with 81 spec files on ten cores, that takes about half the time.
