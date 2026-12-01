import Vide from "@rbxts/vide";

/**
 * The game's UI root: one ScreenGui, kept across respawns, holding every screen. Add a feature's
 * screen here, imported from its client folder.
 */
export function App() {
	return <screengui ResetOnSpawn={false} ZIndexBehavior={Enum.ZIndexBehavior.Sibling} />;
}
