---
"create-baseplate": patch
---

A commit of everything you changed no longer goes through git's stash. A commit that was stopped halfway left a "lint-staged automatic backup" there each time, and your new files were gone from the folder for a moment, under anything else that read them. A commit of a part still sets the rest aside, and puts it back when it is interrupted; if it is killed outright, the next commit says that your work is safe and how to put it back.
