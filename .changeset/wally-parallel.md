---
"create-baseplate": patch
---

Two Luau games that install their Wally packages at once take turns. They failed on the index Wally shares between them, and the message blamed the network.
