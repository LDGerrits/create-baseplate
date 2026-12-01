---
"create-baseplate": minor
---

A multi-place game starts with a shared `platform/places` module (`Places.luau` in Luau, `places.ts` in roblox-ts) that looks a place's ID up by its name in the experience, once, and teleports players there with the retries Roblox advises, so no place ID is written into the code; its `AGENTS.md` points agents at it and says each place's name in the experience must be its folder's name. With Reflex, the State section and the `build-ui` skill now say where a value goes (a system's slice, a feature's controller, or a component's own state), show a first slice with its selector, and show a component reading it; in a Luau game with React, the skill says so too.
