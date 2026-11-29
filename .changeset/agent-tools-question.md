---
"create-baseplate": minor
---

`create-baseplate` asks which coding agents to set the game up for (Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI), with the ones installed here picked, and `--agents claude,cursor` (or `all`) answers it; without a terminal it takes the installed ones, else all. A game gets only those tools' settings; `AGENTS.md`, the skills and the hooks serve every agent. `package.json` records them as `baseplate.agents`, which `create-baseplate sync` follows.
