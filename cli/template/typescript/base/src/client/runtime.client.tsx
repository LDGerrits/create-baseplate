import "./react-config";
import { Flamework } from "@flamework/core";
import React from "@rbxts/react";
import { App } from "./app";
import { Providers } from "./providers";
import { mount } from "./ui/mount";

Flamework.addPathsGlob("src/client/**/*-controller.ts");
Flamework.ignite();

mount(
	<Providers>
		<App />
	</Providers>,
);
