---
"create-baseplate": patch
---

The player data add-ons (ProfileStore and Lapis, in both languages) let a service act once a player's data has loaded: `PlayerDataService.whenLoaded` runs a callback now or on load, and a `loaded` signal fires for each player. Their specs match saved data partly, so adding a saved field doesn't break them.
