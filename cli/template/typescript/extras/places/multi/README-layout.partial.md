## Layout

The game has several places, laid out as [Rogen](https://github.com/LDGerrits/rogen) does for roblox-ts:

```
projects/
  common/src/            code every place shares: server/, client/, shared/
  lobby/                 a place: default.rogen.json, src/ (its entry scripts and UI root), tests/e2e/
  game/                  another place, laid out the same
tsconfig.<place>.json    compiles each place into out/<place>/
```
