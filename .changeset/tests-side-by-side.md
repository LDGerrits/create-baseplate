---
"create-baseplate": minor
---

`mise run test` runs the specs and each end-to-end test side by side instead of one after another, so a game with many of them waits for the slowest, not for the sum. The report keeps its order. A script that loops without yielding is now named once, by its line in an end-to-end test and by the spec and test it ran in otherwise; before, the run was stopped after two minutes without a place.
