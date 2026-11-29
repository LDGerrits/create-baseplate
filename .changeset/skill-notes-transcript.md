---
"create-baseplate": patch
---

The edit hook no longer tells an agent to read a skill it already read with its file tool earlier in the session: it reads the session's transcript, as Claude Code, Codex and Gemini CLI pass it.
