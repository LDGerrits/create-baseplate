## UI

Vide from `@rbxts/vide`. Look at each component's picture: `mise run ui` renders its story offline.

Sound plays through `src/platform/sound/client/sound.ts`, in one of three sound groups, `"Effects"`, `"Music"` or `"UI"`: `playSound(id, "Effects")`. Music plays one looped track at a time, which `stopSounds("Music")` ends. A settings screen sets each group's volume with `setVolume`. The button already clicks in the UI group.
