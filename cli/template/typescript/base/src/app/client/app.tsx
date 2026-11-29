import React from "@rbxts/react";

/**
 * The game's UI root: one ScreenGui, kept across respawns, holding every screen. Add a feature's
 * screen here, imported from its client folder.
 */
export function App() {
	return <screengui ResetOnSpawn={false} />;
}
