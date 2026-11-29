---
"create-baseplate": patch
---

The sync that merges Studio's edits into a pulled `world/` loses nothing in the cases it used to: a Studio edit to a file whose conflict was resolved is merged (from Studio's side at the conflict, so the resolution stands) instead of skipped; a Studio edit to a file the pull deleted is a conflict that keeps Studio's version instead of a note; a save that lands during the merge is synced next time; a sync that stopped halfway has its merged world put back before the next rebuild; and in a multi-place game two places can't sync the shared world at once. On Windows, paths with spaces reach git, rbx-merge and Rojo whole.
