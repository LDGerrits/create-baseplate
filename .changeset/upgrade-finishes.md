---
"create-baseplate": minor
---

`mise run upgrade` always gets to the end, and is easier to finish and to undo:

- Where you and Baseplate changed the same lines of a file such as `AGENTS.md`, `<file>.baseplate-new` is now the two merged, with conflict markers around only those lines. It was Baseplate's whole file, which left you to find what had changed.
- Such a file no longer stops the upgrade before it installs anything. It installs, checks, and says at the end what is left to merge. A project that kept its own `AGENTS.md` when it adopted Baseplate can upgrade: it stopped there every time.
- Whatever stops an upgrade, the way on is to run it again.
- It doesn't start while a file it changes has edits you haven't committed, which `git` couldn't have told apart from its own.
