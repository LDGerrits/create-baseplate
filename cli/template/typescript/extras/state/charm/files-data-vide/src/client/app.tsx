import Vide, { Show } from "@rbxts/vide";
import { useAtom } from "@rbxts/vide-charm";
import { Coins } from "../ui/client/coins";
import { getPlayerData } from "./player-data";
import { Layer } from "../ui/client/layer";

export function App() {
	const data = useAtom(getPlayerData);
	return (
		<Layer>
			<Show when={() => data() !== undefined}>{() => <Coins amount={() => data()?.coins ?? 0} />}</Show>
		</Layer>
	);
}
