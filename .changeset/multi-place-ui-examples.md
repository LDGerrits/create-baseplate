---
"create-baseplate": patch
---

In a multi-place TypeScript game, the build-ui skill's examples of a place's UI root and its controller import the shared code from `projects/common/src`, where it is, instead of the paths of a one-place game that don't resolve there.
