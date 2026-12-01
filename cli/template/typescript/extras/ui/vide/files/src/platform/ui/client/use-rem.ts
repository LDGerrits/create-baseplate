import { Workspace } from "@rbxts/services";
import { source } from "@rbxts/vide";
import { BASE_REM, remFor } from "./rem";

const rem = source(BASE_REM);
let following = false;

/** Makes the rem follow the screen's size from now on. The UI controller calls it before mounting. */
export function followScreen() {
	const camera = Workspace.CurrentCamera;
	if (following || camera === undefined) return;
	following = true;
	rem(remFor(camera.ViewportSize));
	camera.GetPropertyChangedSignal("ViewportSize").Connect(() => {
		rem(remFor(camera.ViewportSize));
	});
}

/**
 * Sizes in rem, so the UI scales with the screen: `rem(3)` is three rem in pixels. It reads a source,
 * so read it in a function prop to follow the screen: `Size={() => UDim2.fromOffset(rem(12), rem(3))}`.
 * Size, position, padding, text and corners all take rem; only `Scale` parts of a UDim and 1-pixel
 * strokes stay as they are. Until `followScreen` runs, as in a story, a rem is `BASE_REM`.
 */
export function useRem(): (units: number) => number {
	return (units) => units * rem();
}
