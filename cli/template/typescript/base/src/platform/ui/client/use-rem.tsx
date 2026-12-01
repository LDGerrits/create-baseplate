// no-story: a provider and a hook; RemProvider draws only what it wraps.
import { useViewport } from "@rbxts/pretty-react-hooks";
import React, { createContext, type ReactNode, useCallback, useContext, useState } from "@rbxts/react";
import { Workspace } from "@rbxts/services";
import { BASE_REM, REFERENCE_SCREEN, remFor } from "./rem";

const RemContext = createContext(BASE_REM);

/** Gives the UI under it a rem that follows the screen's size. The UI root sits inside one. */
export function RemProvider({ children }: { children?: ReactNode }) {
	const [rem, setRem] = useState(() => remFor(Workspace.CurrentCamera?.ViewportSize ?? REFERENCE_SCREEN));
	useViewport((viewport) => {
		setRem(remFor(viewport));
	});
	return <RemContext.Provider value={rem}>{children}</RemContext.Provider>;
}

/**
 * Sizes in rem, so the UI scales with the screen: `rem(3)` is three rem in pixels,
 * `UDim2.fromOffset(rem(12), rem(3))`. Size, position, padding, text and corners all take rem;
 * only `Scale` parts of a UDim and 1-pixel strokes stay as they are. Outside a `RemProvider`, as in a
 * story, a rem is `BASE_REM`.
 */
export function useRem(): (units: number) => number {
	const rem = useContext(RemContext);
	return useCallback((units: number) => units * rem, [rem]);
}
