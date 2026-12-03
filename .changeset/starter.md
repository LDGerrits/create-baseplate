---
"create-baseplate": minor
---

The starter game is a small game that works end to end:

- Code is in four layers (`app`, `features`, `game`, `platform`), and services and controllers start by name: a Luau `…Service` or `…Controller` module, or a roblox-ts `<name>-service.ts`, `-controller.ts` or `-component.ts`.
- The UI starts with a root and a design system of primitives with their stories (a `Button` in Luau; `Text`, `Panel` and `Button`, sized in rem, in TypeScript), and a sound module with Music, Effects and UI groups.
- Signals and cleanup come with Sleitnick's Signal and Janitor.
- The player data add-ons (ProfileStore, Lapis) give a service the moment a player's data has loaded, own the game's one `ProcessReceipt` (`PurchaseService`, granting a product once, after a save that holds it), send the client its player's data, and come with seed helpers for specs. In TypeScript, one `PlayerDataService` works the same over either library, with `OnPlayerLoaded`, `GamePassService`, coins with a VIP pass and a coin pack, a daily bonus, a state library starting with the player's data, `rateLimit` middleware for client events, and `testGame()` for specs.
- A multi-place game has a `Places` module that looks place IDs up by name and teleports with retries.
- The world is Studio's Baseplate template, with the current chat.
