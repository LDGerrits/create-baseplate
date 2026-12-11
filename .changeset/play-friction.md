---
"create-baseplate": patch
---

Smoother playing for agents: `mise run play`'s `server` and `client` code can now wait (`task.wait`, `WaitForChild`), and what it returns reads as tables and instance paths instead of `table: 0x…`. `mise run ui` no longer warns about a Rojo mapping that is fine, and the instructions now cover what offline play can't do.
