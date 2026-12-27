---
"create-baseplate": patch
---

`mise run install` puts the commit hook back to each checkout's own after Claude Code has made a worktree. That has git run the main checkout's hooks everywhere, and `mise run doctor` then said that commits weren't checked, with a fix that did nothing.
