---
"create-baseplate": patch
---

`mise run ui --filter`, `mise run play` and the check keep the pictures of earlier runs: each removes only the ones it takes again. Before, rendering one story deleted the others' pictures while an agent was still going to look at them.
