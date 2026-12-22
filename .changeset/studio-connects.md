---
"create-baseplate": minor
---

Studio 0.751 connects again. It refuses the local address rbx-forge 2.4.1 uses, so `mise run dev` and `mise run studio` opened a Studio without the game's code in it, after three minutes of waiting, and `mise run save` couldn't tell it to save. The tooling now patches rbx-forge to use the name `localhost`, which Studio allows, until a release of rbx-forge does so itself; `mise run studio` takes under ten seconds. `create-baseplate sync` brings it to a game you already have, followed by `mise run install`. The first `mise run dev` or `mise run studio` after it updates forge's plugins in Studio, which every project uses: bring your other games up to date too.

A project that `create-baseplate adopt` set up keeps the pnpm in its `package.json` for its own packages, and `mise.toml` pins the one that installs Baseplate's tooling. If yours pins pnpm 10 or older in `mise.toml`, raise it to the version `create-baseplate sync` names, or the tooling won't install.
