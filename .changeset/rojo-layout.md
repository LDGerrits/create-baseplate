---
"create-baseplate": minor
---

A starter game can be laid out in Rojo's standard folders: `--layout rojo` puts the code in `src/server`, `src/client` and `src/shared`, each mounted on its service, with the four layers inside each (`src/server/features/shop/ShopService.luau`), and a `default.project.json` you edit by hand. `--layout rogen`, the default, keeps each feature's `server`, `client` and `shared` code together and has Rogen place it. Instance paths are the same in both, so requires and tests don't change. A Rojo-layout game has no Rogen config, section of `AGENTS.md` or package, and Rojo leaves the scripts kept in Studio's `ServerScriptService` and `StarterPlayerScripts` alone. It can't be several places yet: `--layout rojo --places multi` is refused. The question is asked after the start question, and recorded as `layout` in the game's add-ons.
