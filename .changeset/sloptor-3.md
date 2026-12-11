---
"create-baseplate": minor
---

TypeScript games compile with Sloptor 3.0.0, about twice as fast, with clearer error messages. Sloptor is now only a compiler: its `bundle`, `asset`, `deploy`, `init` and `dev` commands and the `$asset`, `$git` and `$buildTime` macros are gone (a game Baseplate creates uses none of them), and it no longer ships for Intel Macs or Windows on ARM.
