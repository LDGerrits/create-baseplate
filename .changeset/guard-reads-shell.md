---
"create-baseplate": minor
---

The guard reads an agent's shell command as the shell does. Text a command writes or shows is no longer taken for a command, so a commit message, a heredoc or a `grep` may mention `.env` or `mise run publish`, and work in another repository's `.baseplate/` goes through. It now also sees what it missed: a command inside `bash -c`, `$(…)`, `xargs` or `find -exec`, a script piped to a shell, a file reached after `cd` or through a link, and hooks turned off with `git -c core.hooksPath`. It uses the folder Cursor and Gemini CLI name for a command, and in Copilot the hooks also run for the edit tools other models use (`apply_patch` and `str_replace_editor`).
