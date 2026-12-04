## UI

React from `ReplicatedStorage.Packages.React` (react-lua). Look at each component's picture: `mise run ui` renders its story offline.

`App` (`src/app/client/App.luau`) is a ScreenGui kept across respawns that holds the screens, and each screen places itself. Draw with Roblox's instances, and size in rem, not pixels: `local rem = Rem.useRem()` from `src/platform/ui/client/Rem.luau`, then `TextSize = rem(1.5)`, so the UI fits a phone as well as a monitor.
