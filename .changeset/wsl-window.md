---
"create-baseplate": patch
---

On WSL, `mise run play -- --window` now opens a Windows window that draws on the GPU, instead of a Linux one that ran at about 10 frames a second. The first time, it downloads the renderer's Windows build, checked against `mise.lock`. `--flag` replays what you flag there to the same picture; everything else still runs in WSL.
