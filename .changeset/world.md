---
"create-baseplate": minor
---

Working on the world in Studio loses nothing:

- `world/` maps the services a world uses, and a sync writes values as typed and drops what syncback adds noise with.
- Pulling or switching branch while Studio is open merges Studio's edits into the new `world/` three ways and lists conflicts with the steps to resolve them; `mise run save` ends with what changed and a map check.
- A multi-place game shares `projects/common/world` (assets, props, materials) across its places.
- `mise run render` takes pictures of the built map offline, and each checkout's place is named after it, so an agent can tell its Studio from another's.
