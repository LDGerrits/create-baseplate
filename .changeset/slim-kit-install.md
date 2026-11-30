---
"create-baseplate": patch
---

A project installs only the kit's npm packages it uses. The tooling in `.baseplate/tooling` is a pnpm workspace with one lockfile: its `package.json` holds what every project runs (rbx-forge, lint-staged, cross-spawn, and the language server in roblox-ts), and `packages/biome`, `packages/rogen` and `packages/starter` (TypeScript and the types that check the tooling, and jest-roblox) are written only where the project has a `biome.json`, a `*.rogen.json` or is a starter game. An empty or adopted Luau project without Biome's config installs a fraction of what it did, and the install stays `pnpm install --frozen-lockfile`. `create-baseplate sync` moves a game made before this to the new layout: the tooling's folders, `mise.toml`'s paths, the `.gitignore` and `.styluaignore` lines, Biome's schema path in `biome.json` and its binary path in `.vscode/settings.json`; run `mise run install` after it.
