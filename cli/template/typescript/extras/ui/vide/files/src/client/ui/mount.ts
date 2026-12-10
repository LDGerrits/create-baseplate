import { Players, RunService } from "@rbxts/services";
import Vide, { mount as mountVide } from "@rbxts/vide";

export function mount(app: () => Vide.Node) {
	Vide.strict = RunService.IsStudio();
	return mountVide(app, Players.LocalPlayer.WaitForChild("PlayerGui"));
}
