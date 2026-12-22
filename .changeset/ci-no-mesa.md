---
"create-baseplate": patch
---

A game's `ci.yml` no longer installs Mesa's Vulkan driver: the check runs the UI stories without drawing them, so it needs no graphics driver.
