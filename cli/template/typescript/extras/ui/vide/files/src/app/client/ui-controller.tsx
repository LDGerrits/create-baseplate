import { Controller, type OnStart } from "@flamework/core";
import { Players, RunService } from "@rbxts/services";
import Vide, { mount } from "@rbxts/vide";
import { followScreen } from "../../platform/ui/client/use-rem";
import { App } from "./app";

/** Mounts the UI root into the player's PlayerGui, with a rem that follows the screen. */
@Controller()
export class UiController implements OnStart {
	onStart() {
		// In Studio, Vide checks for mistakes and gives readable errors; live servers skip that cost.
		Vide.strict = RunService.IsStudio();
		followScreen();
		mount(() => <App />, Players.LocalPlayer.WaitForChild("PlayerGui"));
	}
}
