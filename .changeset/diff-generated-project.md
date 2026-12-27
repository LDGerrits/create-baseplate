---
"create-baseplate": patch
---

`mise run ui diff <ref>` works in a TypeScript game whose `default.project.json` is written by a generator such as Rogen, and mounts the code as it was at that ref. It stopped there, because git doesn't hold the file.
