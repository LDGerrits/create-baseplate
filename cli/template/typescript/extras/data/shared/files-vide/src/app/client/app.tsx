import Vide, { Show } from "@rbxts/vide";
import { Coins } from "../../coins/client/coins";
import { usePlayerData } from "../../player-data/client/use-player-data";
import { Layer } from "../../ui/client/layer";

export function App() {
	const data = usePlayerData();
	return (
		<Layer>
			<Show when={() => data() !== undefined}>{() => <Coins amount={() => data()?.coins ?? 0} />}</Show>
		</Layer>
	);
}
