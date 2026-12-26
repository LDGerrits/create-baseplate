---
title: Publishing
description: Publish your game from Studio, the command line or CI, roll back, and read the errors of a new version.
---

Agents don't publish. A hook stops them, and they tell you when a change is ready. With `--managed partial`, you publish from Studio, and the rest of this page doesn't apply.

## The first publish

```sh
mise run build
```

This builds `build/game.rbxl` from your code and map. Open it in Studio and use **File > Publish to Roblox**. That also creates the experience.

## From the command line

`mise run publish` builds the place and publishes it. It needs a key with `universe-places:write` on that experience, from [Creator Hub](https://create.roblox.com/dashboard/credentials), in `.env`:

```sh
ROBLOX_PUBLISH_API_KEY=...
ROBLOX_PUBLISH_UNIVERSE_ID=<experience ID>
ROBLOX_PUBLISH_PLACE_ID=<place ID>
```

The published build leaves out tests, stories and test libraries; the check makes sure of it.

## From CI

The best way: every version comes from a commit, so you can always publish it again. `.github/workflows/publish.yml` publishes to separate experiences:

| Target | When |
| --- | --- |
| dev | Each push to main, once CI passes |
| stable (optional) | A version tag, such as `v1.2.0`, for testers before players get it |
| prod | The same tag, once someone approves it |

To set up a target:

1. Create its experience and publish it once from Studio.
2. In your GitHub repository, under **Settings > Environments**, add an environment named after the target with the secret `ROBLOX_PUBLISH_API_KEY`, a key for that experience only. Prod's key also needs `universe-datastores.control:snapshot`, so player data is snapshotted before each release.
3. Under **Settings > Secrets and variables > Actions > Variables**, add `ROBLOX_<TARGET>_UNIVERSE_ID` and `ROBLOX_<TARGET>_PLACE_ID`.
4. Give prod **required reviewers**, so a tag waits for approval.

Never edit dev, stable or prod in Studio: the next publish replaces them with what's in git.

### Without GitHub Actions

A private repository on GitHub's free plan has about 2,000 minutes of Actions a month, shared with your other private repositories, and a check takes two or three. When they're used up, CI and `publish.yml` don't run until next month, or until you add a payment method. Your work goes on: the hooks run the same check on your machine, all of it before each push.

To publish meanwhile, publish from your machine. Check out the commit to publish, put the target's key and IDs in `.env`, and run:

```sh
mise run check --all
mise run publish
```

Before a publish to prod, snapshot its player data, as `publish.yml` does:

```sh
mise exec -- node .baseplate/tooling/scripts/with-env.ts ROBLOX_PUBLISH_* -- node .baseplate/tooling/scripts/snapshot.ts
```

## Passes and products

Baseplate publishes the place, not what's for sale in it. With a few passes or products, make them on Creator Hub and keep their IDs in one module of your code.

With many, or with separate dev and prod experiences that each need their own, [Bedrock](https://bedrock-livid.vercel.app/) can manage them from a config file in git and write a module with the IDs. Baseplate doesn't install it, because it's young and still changes its config between versions. To add it, pin `"github:christopher-buss/bedrock"` under `[tools]` in `mise.toml`, then run `mise lock` and `mise install`.

Leave `filePath` out of the places in its config, so the only thing that publishes your place is still `mise run publish` or CI. Run `bedrock deploy` yourself: it changes the live experience, and the hook that stops agents from publishing doesn't cover it.

## Rolling back

To put an earlier version live, tag its commit with a new version and approve it.

When players can't wait for CI, use Roblox's [Version History](https://create.roblox.com/docs/projects/version-history): restore the version in Studio or the Creator Dashboard, then open the place in Studio and publish it, because restoring alone doesn't. Restart the servers after that. Git still has the broken version, so revert it there before the next tag.

If a release damaged player data, the snapshot taken before it lets you restore old values for 30 days, through Roblox's [data store versioning](https://create.roblox.com/docs/cloud/guides/data-store-api-handling).

## Old servers

Roblox keeps servers on the old version running after you publish, so a player can leave a new server and join an old one. An update that only adds a saved field is safe: the old server loads the newer save and keeps the field. In a roblox-ts game, its migration has to be marked `backwardsCompatible: true` for that, or the old server kicks the player.

After an update that removes or changes a saved field, restart the old servers: in the Creator Dashboard, under **Configurations > Server management**, with **Restart only servers with outdated versions**.

## Errors in a new version

```sh
mise run errors 42
```

lists the errors first seen in version 42 of your dev place or later, with stack traces, most frequent first. It uses a read-only key, `ROBLOX_ERRORS_API_KEY`, so your agent can run it after you publish.
