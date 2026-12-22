---
"create-baseplate": minor
---

Lay out your code as you like: every task now follows the project file, so a folder per feature, layers, or folders with names of your own (`code/ServerCode` on `ServerScriptService`) work without changing a setting. The check used to ask for `server/`, `client/` and `shared/`. It now fails on a file no mount holds, and on a `server/` folder that would be sent to clients or a `client/` folder that never leaves the server. A roblox-ts game's code can also sit outside `src/`, in whatever `rootDir` its `tsconfig.json` names.
