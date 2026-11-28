---
"create-baseplate": minor
---

A new game keeps its map in Studio by default: Rojo manages only the code (`--managed partial`), and Asphalt stays out unless you ask for it. Pass `--managed full` for a game whose map and lighting are files in git, built and published from there. `create-baseplate sync` still treats a game made before the question as `full`.
