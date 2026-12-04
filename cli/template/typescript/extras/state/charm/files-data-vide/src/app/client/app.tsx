import Vide, { Show } from "@rbxts/vide";
import { useAtom } from "@rbxts/vide-charm";
import { Coins } from "../../game/coins/client/coins";
import { getPlayerData } from "../../game/player-data/client/player-data";
import { Layer } from "../../platform/ui/client/layer";

export function App() {
	const data = useAtom(getPlayerData);
	return (
		<Layer>
			<Show when={() => data() !== undefined}>{() => <Coins amount={() => data()?.coins ?? 0} />}</Show>
		</Layer>
	);
}
