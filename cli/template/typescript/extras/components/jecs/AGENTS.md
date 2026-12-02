## Components

Entities live in a Jecs world (`@rbxts/jecs`). Keep one world for the game, in a system of `game/`, so the systems of every feature query the same entities, and write each system as a function of the world and the time, so a spec runs it on a world of its own. Reach for it when many entities share behaviour each frame; one behaviour on one tag is a service over `CollectionService` and a `Janitor` per instance, as the add-feature skill shows. Jecs documents its API in the comments of `node_modules/@rbxts/jecs/src/jecs.d.ts`, and in `jecs.luau` beside it.
The coin pickup (`src/features/coin-pickup/server/coin-pickup-service.ts`) is such a service. <!-- when: data=lapis|profilestore -->
