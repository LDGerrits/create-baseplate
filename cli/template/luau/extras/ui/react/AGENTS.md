## UI

React from `ReplicatedStorage.Packages.React` (react-lua). Look at each component's picture: `mise run ui` renders its story offline.

Sound plays through `src/platform/sound/client/Sound.luau`, in one of three sound groups, `"Effects"`, `"Music"` or `"UI"`: `Sound.play(id, "Effects")`. Music plays one looped track at a time, which `Sound.stop("Music")` ends. A settings screen sets each group's volume with `Sound.setVolume`. The button already clicks in the UI group.
