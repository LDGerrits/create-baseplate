---
"create-baseplate": patch
---

On a busy machine the hook that checks each edit answers before the agent's tool stops it after 30 seconds: it says what it found so far and that the rest isn't checked yet, where it used to say nothing, which an agent reads as no problems. ESLint keeps running for the next edit. And with several agents in one folder, one that only read is no longer sent back at its end for what another is still changing.
