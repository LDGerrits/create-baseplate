## UI

Vide from `@rbxts/vide`. Look at each component's picture: `mise run ui` renders its story offline.

`App` (`src/app/client/app.tsx`) holds the screens, each in a `Layer` (`src/platform/ui/client/layer.tsx`, a ScreenGui kept across respawns), and each screen places itself. Draw with Roblox's instances, and size in rem, not pixels: `const rem = useRem()` (`src/platform/ui/client/rem.ts`), then `Size={() => UDim2.fromOffset(rem(12), rem(3))}`, so the UI fits a phone as well as a monitor.
