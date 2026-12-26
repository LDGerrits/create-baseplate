---
title: Keys
description: The keys and settings a game can use, what each one is for, and the secrets CI needs.
---

You don't need any of these to build and test. Add a key when you use what it's for, as `NAME=value` in a file `.env` in the game's folder (a new game has a `.env.example` to copy). Git ignores `.env`, and each task only sees its own keys.

## On your machine

| Variable | For |
| --- | --- |
| `ROBLOX_ASSET_DELIVERY_API_KEY` | Drawing your game's own images and meshes in `mise run play` and `mise run ui`, and downloading a place with `mise run world:pull`. Create it on your own account with `legacy-asset:manage`, and keep it on your machine. |
| `ROBLOX_OPEN_CLOUD_API_KEY`, `ROBLOX_UNIVERSE_ID`, `ROBLOX_PLACE_ID` | Running tests in real Roblox (`mise run test:engine`). Use an experience made only for tests, with a key that has `universe-places:write` and `universe.place.luau-execution-session:write`. |
| `ROBLOX_PUBLISH_API_KEY`, `ROBLOX_PUBLISH_UNIVERSE_ID`, `ROBLOX_PUBLISH_PLACE_ID` | `mise run publish`. A key with `universe-places:write` on the experience you publish to. With several places, name each: `lobby=123,game=456`. |
| `ROBLOX_ERRORS_API_KEY`, `ROBLOX_ERRORS_UNIVERSE_ID`, `ROBLOX_ERRORS_PLACE_ID` | `mise run errors`. A read-only key with `universe.analytics:read` on your dev experience. |
| `ASPHALT_API_KEY` | Uploading images and sounds with Asphalt, if you [add it](/world-and-studio/#images-and-sounds). A key with `asset:read` and `asset:write`. |
| `R_INTERFACE_ROBLOX_CONTENT` | Text in pictures on a machine without Studio: the path to a copy of Studio's `content` folder. |

Keep the publish key apart from the test key: a key reaches every place in its experience.

## In GitHub

Under **Settings > Secrets and variables > Actions**:

| Name | For |
| --- | --- |
| `ROBLOX_OPEN_CLOUD_API_KEY` (secret), `ROBLOX_UNIVERSE_ID` and `ROBLOX_PLACE_ID` (variables) | Running the tests in real Roblox on each push to main. |
| `ROBLOX_PUBLISH_API_KEY` (environment secret) and `ROBLOX_<TARGET>_…` variables | Publishing: see [Publishing](/publishing/#from-ci). |
