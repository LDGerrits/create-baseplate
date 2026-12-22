---
"create-baseplate": minor
---

A failure says what broke first, and says it once:

- A failing spec is no longer cut off by the ones that passed. In a game with a few dozen specs, `mise run check` used to show only passing tests and leave the failure out.
- An end-to-end test leads with the error that came first and where it is; what the other side gave up waiting for because of it is one line. The hint about physics shows only when the test touches or moves something.
- A story that raises an error in React names the component's file and line.
- A script that loops without yielding when the game starts is named by file and line, and the check stops there. It used to run the tests against the same loop too, for minutes.
- A broken `*.project.json` or `.rbxm` is named, without a stack trace of the tooling.
