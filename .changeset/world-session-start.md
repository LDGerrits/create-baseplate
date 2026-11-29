---
"create-baseplate": patch
---

`forge up` no longer reports a failed sync on a normal start: a save-watcher sync that fires right after the session builds its place records the build and syncs, instead of saying the place wasn't built by forge. `edit-world` adds how to preview prop assets while building without syncing them, where a prop's pivot goes, and how to keep a map fast.
