## Layout

The game has several places, each a folder in `projects/` with its own `default.project.json`, which mounts the code they share and its own:

```
projects/
  common/src/            code every place shares: server/, client/, shared/
  common/world/          the world every place shares: ReplicatedStorage/Assets, ServerStorage, MaterialService
  lobby/                 a place: default.project.json, src/ (its entry scripts and UI root), world/, tests/e2e/
  game/                  another place, laid out the same
tsconfig.<place>.json    compiles each place into out/<place>/
```
