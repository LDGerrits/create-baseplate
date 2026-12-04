// no-story: a provider and a hook.
import { useViewport } from "@rbxts/pretty-react-hooks";
import React, { createContext, type PropsWithChildren, useContext, useState } from "@rbxts/react";

const BASE_REM = 16;
const BASE_RESOLUTION = new Vector2(1920, 1080);

const RemContext = createContext(BASE_REM);

function remFor(viewport: Vector2) {
	const scale = math.min(viewport.X / BASE_RESOLUTION.X, viewport.Y / BASE_RESOLUTION.Y);
	return math.max(8, math.round(BASE_REM * (scale < 1 ? (1 + scale) / 2 : scale)));
}

export function RemProvider({ children }: PropsWithChildren) {
	const [rem, setRem] = useState(BASE_REM);
	useViewport((viewport) => setRem(remFor(viewport)));
	return <RemContext.Provider value={rem}>{children}</RemContext.Provider>;
}

export function useRem() {
	const rem = useContext(RemContext);
	return (units: number) => units * rem;
}
