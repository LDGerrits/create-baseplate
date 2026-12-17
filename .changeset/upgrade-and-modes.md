---
"create-baseplate": patch
---

`sync` now names each agent file this version dropped that your game had changed, such as an old skill you edited, so you can decide whether to delete it; before, it stayed without a word. And the commit hook keeps a script's executable bit when git ignores file modes, as Git for Windows does, so a shell script you add on Windows still runs on macOS, Linux and CI.
