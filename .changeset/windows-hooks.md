---
"create-baseplate": patch
---

On Windows, a game can sit in a folder whose path has letters such as é or ü (`C:\Users\Jürgen`): before, its first check failed because luau-lsp couldn't read the folder. The hooks that agent tools start in PowerShell (Cursor, Gemini CLI and Copilot) work in a UTF-8 console, where the guard let everything through and the edit and stop hooks said nothing. They also start in half a second, where the first one on a machine could take over ten. In a Luau game the edit hook reports type errors, and the tasks no longer print Node's `DEP0190` warning.
