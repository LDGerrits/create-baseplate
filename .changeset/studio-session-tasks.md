---
"create-baseplate": minor
---

Agents open, restart and close Studio with `mise run studio`, `mise run studio:restart` and `mise run studio:stop`. `mise run studio` waits until Studio's MCP lists the Studio it opened and prints the `studio_id` to drive, so an agent no longer polls or picks among Studios; `studio:stop` ends only a session `mise run studio` started, never one a `mise run dev` terminal holds; both clear what a killed session left behind. The hook blocks forge's own session commands for agents. `mise run dev` joins a session an agent started, says so when another terminal already runs it, and clears a killed session's leftovers instead of failing.
