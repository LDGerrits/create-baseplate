---
"create-baseplate": minor
---

The check no longer passes without checking. It now fails on a Luau service or controller that nothing requires (so its `start` never runs), on test files no run picks up, on empty Luau tests, on a rate limit of 0 seconds, and on turning Luau's type checker down (`.luaurc` set to anything but strict, or `--!nocheck` without a reason). A `check` or `ci` task of your own in `mise.toml` no longer replaces Baseplate's check in the agent's stop hook or the commit hook: both run, so yours can only add to it. Agents can't write into `.baseplate/` from the shell either. The TypeScript message about an unguarded remote points at the right file.
