---
"create-baseplate": patch
---

The tooling's modules that the hooks, the scripts and the game's own configs all import (the game model, the rules, the source checks' parsers, the Rojo project helpers) moved into `.baseplate/tooling/lib/`; `create-baseplate sync` points a game's `*.config.ts` at them. VS Code's explorer nests each file under the one it belongs with: the Luau tools' configs and Selene's `roblox.yml` under `.luaurc`, the kit's tool configs under `mise.toml`, a place file's Studio lock under the place, `asphalt.lock.toml` under `asphalt.toml`; the place file itself stays in view. Empty and adopted projects nest the same way.
