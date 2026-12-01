import React from "@rbxts/react";

/**
 * The game's UI root: one ScreenGui, kept across respawns, holding every screen. Add a feature's
 * screen here, imported from its client folder, each inside its own `ErrorBoundary` (from
 * `platform/ui/client/error-boundary.tsx`), so a screen that fails leaves the others on screen.
 */
export function App() {
	return <screengui ResetOnSpawn={false} ZIndexBehavior={Enum.ZIndexBehavior.Sibling} />;
}
