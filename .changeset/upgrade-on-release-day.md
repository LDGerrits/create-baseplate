---
"create-baseplate": patch
---

`mise run upgrade` moves a game to a release on the day it comes out. In a Luau game it ran the release before for the first day, because pnpm skips a package younger than that.
