# This repository's CI and releases

- **Releasing is a workflow of its own**, started when CI is done. npm trusts `release.yml` by name, and CI also runs on pull requests, where every job would need a condition to stay out of it.
- **It looks at the "CI passed" job and not at the run.** The engine job may be red on `main` without stopping a release, and one red job makes the whole run failed. `continue-on-error` would hide that it's red.
- **It checks twice that it's on the tip of `main`**, the second time just before the changesets action. That action uses the workflow's own commit, so an old run could otherwise publish out of order.
- **The release pull request creates no games.** It adds a version and a changelog, and `main` is tested again before anything is published.
- **On one of Renovate's pull requests, an engine job that was replaced turns "CI passed" red.** GitHub keeps one waiting job in a group and cancels the others. Run it again. Accepting `cancelled` would let an update merge that never ran in Roblox.
- **An engine is tried again only when Roblox was at fault**, once, after a minute. After a second failure the other games are skipped, because they would spend the quota on an outage.
- **The pnpm store is cached for the authors of our packages**, more than for speed: npm counts every download, and each job creates games from an empty store.
- **Don't give `jdx/mise-action` a `sha256`.** It then skips its own check of the signature.
- **Mesa's cached packages are installed with `dpkg`.** apt reads local files as another user, who can't enter the runner's temporary folder, so the cache never worked.

## The docs site

`www/public/og.png` is made by hand. Make it again when the headline changes: the test only sees that it's there.
