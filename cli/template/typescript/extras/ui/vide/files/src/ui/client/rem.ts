import { Workspace } from "@rbxts/services";
import { source } from "@rbxts/vide";

const BASE_REM = 16;
const BASE_RESOLUTION = new Vector2(1920, 1080);

function remFor(viewport: Vector2) {
	const scale = math.min(viewport.X / BASE_RESOLUTION.X, viewport.Y / BASE_RESOLUTION.Y);
	return math.max(8, math.round(BASE_REM * (scale < 1 ? (1 + scale) / 2 : scale)));
}

const rem = source(BASE_REM);
let resized: RBXScriptConnection | undefined;

function follow(camera: Camera | undefined) {
	resized?.Disconnect();
	if (!camera) return;
	const update = () => rem(remFor(camera.ViewportSize));
	update();
	resized = camera.GetPropertyChangedSignal("ViewportSize").Connect(update);
}

follow(Workspace.CurrentCamera);
Workspace.GetPropertyChangedSignal("CurrentCamera").Connect(() => follow(Workspace.CurrentCamera));

export function useRem() {
	return (units: number) => units * rem();
}
