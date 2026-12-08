---
"create-baseplate": patch
---

A Luau game gets the TypeScript starter's fixes. With Lapis, the collection's options and migrations sit beside the `PlayerData` type, and a spec fails when a saved field lacks a migration. With Reflex and saved data, each player gets only their own data, and `addCoins` no longer drops the other fields of what it saves. With a state library, what the UI shows lives there, not in controllers. `Rem` follows a new camera, and ProfileStore's kick no longer says another server opened the data.
