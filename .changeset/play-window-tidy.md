---
"create-baseplate": patch
---

`mise run play --window` no longer fills the terminal with warnings about the offline engine that headless play already leaves out, such as the default animations it can't load. On WSL, the Windows builds of r-interface it downloads are deleted once no game has used them for two weeks.
