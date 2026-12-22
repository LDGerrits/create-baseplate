---
"create-baseplate": patch
---

Adding the first `.fbx`, `.blend` or other source art no longer leaves four untracked files in `.githooks/`: git ignores the hooks Git LFS writes there for each clone.
