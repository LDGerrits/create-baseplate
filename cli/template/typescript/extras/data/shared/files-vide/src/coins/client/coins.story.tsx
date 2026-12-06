import { CreateVideStory } from "@rbxts/ui-labs";
import Vide from "@rbxts/vide";
import { Coins } from "./coins";

export = CreateVideStory({ vide: Vide, controls: { amount: 120 } }, ({ controls }) => <Coins amount={controls.amount} />);
