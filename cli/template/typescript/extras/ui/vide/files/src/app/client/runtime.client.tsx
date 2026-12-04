import { Flamework } from "@flamework/core";
import { Players, RunService } from "@rbxts/services";
import Vide, { mount } from "@rbxts/vide";
import { App } from "./app";

Flamework.addPathsGlob("src/**/client/*-controller.ts");
Flamework.addPathsGlob("src/**/client/*-component.ts");
Flamework.ignite();

Vide.strict = RunService.IsStudio();
mount(() => <App />, Players.LocalPlayer.WaitForChild("PlayerGui"));
