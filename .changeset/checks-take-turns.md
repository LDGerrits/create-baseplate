---
"create-baseplate": minor
---

Checks on one machine take turns: it runs one for every two cores, or for every 4 GB of memory if that is fewer, over all games and worktrees, and the others wait and say so. With many agents at work the checks slowed each other down until they ran into their time limits. A single check is as fast as before, and waiting doesn't count towards any limit. In one folder a check now always waits for the one before it; it gave up after five minutes and ran beside it.
