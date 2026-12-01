## UI

Vide from `@rbxts/vide`. Look at each component's picture: `mise run ui` renders its story offline.

The game's look lives in `src/platform/ui/client/`: `theme.ts` (colours, fonts, text sizes, corners) and the primitives built on it, `Text`, `Panel` and `Button`, each with its story. Build screens from them rather than raw instances, so every screen looks the same and a restyle is one edit to `theme.ts`. Size in rem, not pixels: `const rem = useRem()`, then `Size={() => UDim2.fromOffset(rem(12), rem(3))}`, so the UI fits a phone as well as a monitor. Animate with Vide's `spring` and the game's springs in `springs.ts`.

Sound plays through `src/platform/sound/client/sound.ts`, in one of three sound groups, `"Effects"`, `"Music"` or `"UI"`: `playSound(id, "Effects")`. Music plays one looped track at a time, which `stopSounds("Music")` ends. A settings screen sets each group's volume with `setVolume`. The button already clicks in the UI group.
