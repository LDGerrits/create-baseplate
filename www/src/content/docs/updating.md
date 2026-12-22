---
title: Keeping it up to date
description: How a game gets new versions of its tools and packages, and of Baseplate's agent files and tooling.
---

Each Baseplate release pins tools and packages that were tested together: the mise tools, the Wally or npm packages, the actions in the workflows. When a new one is out, `mise run dev` and your agent tell you, once a day. To move your game to it:

```sh
mise run upgrade
```

It says what changed, then:

- merges Baseplate's new agent files (`AGENTS.md`, the skills, the hooks) and workflows with your own edits, and replaces its tooling;
- moves each tool and package you left at Baseplate's version to the new one. One you changed keeps your version, and one you added is left alone;
- installs, and runs the check.

Or ask your agent to update Baseplate, and its `upgrade` skill does it for you.

Where you and Baseplate changed the same lines, your file stays, and `<file>.baseplate-new` beside it is the two merged, with those lines between conflict markers. Settle them and move it over your file; the check fails until you do.

When an upgrade stops, on a problem or a Ctrl-C, run it again and it goes on from there. To undo one you haven't committed, `git stash -u` puts it aside, and `mise run install` installs the old packages again.

To update a tool or package sooner, change its version yourself: from then on it's yours, and an upgrade keeps it. The exception is the tools Baseplate's tooling runs, such as Rojo and Lune: it was built against their versions, so they always move with Baseplate.

The rest of the game is yours once created. Baseplate never changes your code.
