---
"create-baseplate": patch
---

`mise run upgrade` runs the newest release also when you upgraded within the last day. pnpm ran the version it had fetched then again, so a game could stop with "newer than this one", or miss the new release. A game on an earlier version can still meet this once: run `npx create-baseplate@latest upgrade` in it.
