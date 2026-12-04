import "./react-config";
import { Flamework } from "@flamework/core";
import React, { StrictMode } from "@rbxts/react";
import { ReflexProvider } from "@rbxts/react-reflex";
import { createPortal, createRoot } from "@rbxts/react-roblox";
import { Players } from "@rbxts/services";
import { store } from "../../game/store/client/store";
import { RemProvider } from "../../platform/ui/client/rem";
import { App } from "./app";

Flamework.addPathsGlob("src/**/client/*-controller.ts");
Flamework.addPathsGlob("src/**/client/*-component.ts");
Flamework.ignite();

createRoot(new Instance("Folder")).render(
	createPortal(
		<StrictMode>
			<ReflexProvider producer={store}>
				<RemProvider>
					<App />
				</RemProvider>
			</ReflexProvider>
		</StrictMode>,
		Players.LocalPlayer.WaitForChild("PlayerGui"),
	),
);
