---
"create-baseplate": patch
---

The guard now stops an agent writing scripts in Studio (Studio's `multi_edit`, and `execute_luau` that sets a script's source or makes a script): the code is in files, and the next sync would overwrite the edit.
