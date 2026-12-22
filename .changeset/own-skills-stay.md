---
"create-baseplate": patch
---

`mise run upgrade` no longer deletes your own skills. Where `.claude/skills` is a folder, as on Windows without the right to make links or in a project that had its own before it adopted Baseplate, an upgrade replaced the whole folder. It now changes only the files in it that are Baseplate's and that you didn't edit.
