---
"create-baseplate": patch
---

A TypeScript game with Lapis keeps its collection's options, migrations included, beside the `PlayerData` type, and a spec runs what the first version saved through the migrations, so a saved field added without one fails the tests instead of kicking every returning player. The Reflex client store listens to the server only while the game runs, so a story can import it. `AGENTS.md` no longer says services own state the store holds.
