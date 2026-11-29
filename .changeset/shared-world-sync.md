---
"create-baseplate": patch
---

In a multi-place game, a pull that changes the shared world (`projects/common/world/`) is noticed like one that changes a place's `world/`: Studio's edits are merged into both folders, each edit into the folder of the node that holds it. The unmapped-content check counts the shared world's paths as the world's and names its project file too.
