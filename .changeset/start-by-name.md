---
"create-baseplate": minor
---

Services and controllers start by name, and `mise run feature` is gone. A Luau game's entry scripts start every module named `…Service` in a `server/` folder and `…Controller` in a `client/` folder, platform first, then game, then features (`src/platform/loader`); a roblox-ts game's start every Flamework class in a file named `<name>-service.ts`, `<name>-controller.ts(x)` or `<name>-component.ts` through `Flamework.addPathsGlob`, which Sloptor compiles into static imports. A new one is never listed or imported anywhere, and the check fails on one whose name or folder the entry scripts wouldn't find. Add-on manifests lose their `imports` field.
