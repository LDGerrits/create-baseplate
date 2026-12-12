---
"create-baseplate": patch
---

A test now fails when a starter's `pnpm-lock.yaml` or `wally.lock` stops matching its manifest, so every new game installs the same packages from its lockfile. The docs say which projects are committed at once with `--no-install`.
