---
"create-baseplate": patch
---

A multi-place game has a shared world, `projects/common/world`: `ReplicatedStorage.Assets` (a library of assets), `ServerStorage` (props) and `MaterialService`, merged into every place's build, so a prop or material made once is in every place. Each place keeps its own map, lighting and the other services, and its own assets and props in `Assets.<Place>` and `ServerStorage.<Place>`. Studio opens a place built from both (`projects/<place>/world.project.json`, written by `mise run generate`), and `mise run sync <place>` writes each edit to the folder of the node it is in. The world types, the world check and the pull request summary of changed `.rbxm` files cover the shared world too.
