import { Controller, type OnStart } from "@flamework/core";
import { client, type SyncPayload } from "@rbxts/charm-sync";
import { PlayerDataNetwork } from "../../shared/player-data/player-data-network";
import { setPlayerData } from "./player-data-state";

const events = PlayerDataNetwork.createClient({});

@Controller()
export class PlayerDataController implements OnStart {
	onStart() {
		client.addSignals({ playerData: setPlayerData });
		events.sync.connect((payloads) => client.patch(payloads as SyncPayload[]));
	}
}
