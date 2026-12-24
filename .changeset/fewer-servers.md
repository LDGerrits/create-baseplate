---
"create-baseplate": patch
---

A machine keeps at most one ESLint server for every 3 GB of its memory, and no fewer than two. Each worktree of a TypeScript game has one for ten minutes after an edit, of about half a gigabyte, so forty agents could fill the memory with them. The one used longest ago now makes room for a new one.
