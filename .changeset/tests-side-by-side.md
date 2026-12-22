---
"create-baseplate": minor
---

`mise run test` runs the specs and each end-to-end test side by side instead of one after another, so a game with many of them waits for the slowest, not for the sum. The report keeps its order. A test whose script loops without yielding now says which line loops, and says it once; before, it was stopped after two minutes without a place.
