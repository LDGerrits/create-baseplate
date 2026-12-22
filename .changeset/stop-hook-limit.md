---
"create-baseplate": patch
---

When `mise run check` takes longer than the three minutes an agent tool gives the hook that runs it as the agent stops, the hook now stops the check, with everything it started, and tells the agent. The tool used to end the hook without a word, so the agent finished as if the check had passed, while the check ran on in the background.
