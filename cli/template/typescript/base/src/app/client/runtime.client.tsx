import "./react-config";
import { Flamework } from "@flamework/core";
import React from "@rbxts/react";
import { mount } from "../../ui/client/mount";
import { App } from "./app";
import { Providers } from "./providers";

Flamework.addPathsGlob("src/**/client/*-controller.ts");
Flamework.ignite();

mount(
	<Providers>
		<App />
	</Providers>,
);
