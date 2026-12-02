---
"create-baseplate": minor
---

- A game where Renovate doesn't run hears when a newer create-baseplate is out: `mise run doctor` warns, with `pnpm dlx create-baseplate@latest upgrade` as the fix, and at the start of a Claude Code session the agent is asked to tell you, once a day. npm is asked at most once a day; nothing is said offline, in CI, or with `BASEPLATE_NO_UPDATE_CHECK=1`.
