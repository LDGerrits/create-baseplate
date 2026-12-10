## UI

Vide from `@rbxts/vide`. Look at each component's picture: `mise run ui` renders its story offline.

`App` (`src/client/app.tsx`) holds the screens, each in a `Layer` (`src/client/ui/layer.tsx`, a ScreenGui kept across respawns), and each screen places itself. Draw with Roblox's instances, and size in rem, not pixels: `const rem = useRem()` (`src/client/ui/rem.ts`), then `Size={() => UDim2.fromOffset(rem(12), rem(3))}`, so the UI fits a phone as well as a monitor.
