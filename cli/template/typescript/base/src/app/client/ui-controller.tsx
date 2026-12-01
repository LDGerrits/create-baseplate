import { Controller, type OnStart } from "@flamework/core";
import React, { StrictMode } from "@rbxts/react";
import { createPortal, createRoot } from "@rbxts/react-roblox";
import { Players } from "@rbxts/services";
import { RemProvider } from "../../platform/ui/client/use-rem";
import { App } from "./app";

/** Mounts the UI root into the player's PlayerGui, inside what every screen reads: the rem. */
@Controller()
export class UiController implements OnStart {
	onStart() {
		const root = createRoot(new Instance("Folder"));
		root.render(
			<StrictMode>
				<RemProvider>{createPortal(<App />, Players.LocalPlayer.WaitForChild("PlayerGui"))}</RemProvider>
			</StrictMode>,
		);
	}
}
