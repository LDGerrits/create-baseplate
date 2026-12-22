---
"create-baseplate": patch
---

On Windows, the check no longer fails with `EEXIST: file already exists, symlink` in a new game whose folder has letters outside ASCII, when two of its steps linked to the folder at the same moment.
