import React, { type ReactNode, StrictMode } from "@rbxts/react";
import { createPortal, createRoot } from "@rbxts/react-roblox";
import { Players } from "@rbxts/services";

export function mount(app: ReactNode) {
	const root = createRoot(new Instance("Folder"));
	root.render(<StrictMode>{createPortal(app, Players.LocalPlayer.WaitForChild("PlayerGui"))}</StrictMode>);
	return root;
}
