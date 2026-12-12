import { Networking } from "@flamework/networking";
import type { BroadcastAction } from "@rbxts/reflex";

interface ClientToServer {
	start(): void;
}

interface ServerToClient {
	dispatch(actions: BroadcastAction[]): void;
}

export const StoreNetwork = Networking.createEvent<ClientToServer, ServerToClient>();
