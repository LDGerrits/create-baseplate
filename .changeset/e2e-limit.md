---
"create-baseplate": patch
---

An end-to-end test gets 300 simulated seconds, not 30, and a test that never prints `@done` in that time says so, with what to do (shorten the interval, or pass the time in and test the timer in a spec), before it mentions touch and physics. The `write-tests` skill states the limit and no longer implies a long wait is always fine.
