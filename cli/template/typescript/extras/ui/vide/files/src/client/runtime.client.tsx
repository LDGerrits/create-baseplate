import { Flamework } from "@flamework/core";
import Vide from "@rbxts/vide";
import { mount } from "./ui/mount";
import { App } from "./app";

Flamework.addPathsGlob("src/client/**/*-controller.ts");
Flamework.ignite();

mount(() => <App />);
