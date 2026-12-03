---
"create-baseplate": minor
---

Agents get more done with less said:

- The edit hook runs after every write, the shell's included: it formats, applies lint fixes, reports what's left and type-checks what no language server saw. The stop hook runs the check; the guard stops edits to generated files, publishing however it's asked for, reading any `.env` but `.env.example`, and writing scripts in Studio.
- `AGENTS.md` is shorter and lists the skills near the top; the hooks name a skill once a session when an agent writes a file it covers, and again after the conversation is compacted.
- `mise run install` registers Roblox Studio's MCP with the installed agent tools, and `mise run studio` opens Studio and prints the `studio_id` to drive; `studio:restart` and `studio:stop` close the loop. A game whose map stays in Studio says what to do when the MCP isn't connected.
- Claude Code's shell finds the game's tools by name, and its language server sees modules added during a session.
