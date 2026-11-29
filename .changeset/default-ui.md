---
"create-baseplate": minor
---

A new game has a UI to start from: an empty root (`App`, a `ScreenGui` kept across respawns) mounted when the client starts, and a `Button` primitive with its story in `src/platform/ui/client/`, so `mise run ui` draws a picture on a fresh game. Each UI library (Vide or React, in either language) gets its own version.
