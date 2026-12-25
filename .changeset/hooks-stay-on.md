---
"create-baseplate": patch
---

Agents can no longer turn Baseplate's hooks off without asking you. The guard refuses a change to what starts them (`.agents/hooks/run` and its Windows twins, and Baseplate's `.githooks/pre-commit`), and a change of an agent tool's settings that takes one of them out or sets `disableAllHooks` or its like. Adding hooks and permissions stays allowed, and so do your own files in those folders. When a command changes the hooks or `.baseplate/tooling/` in a way the guard can't see beforehand, such as from a Python script, the agent is told to undo it.
