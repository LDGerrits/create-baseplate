import { Networking } from "@flamework/networking";

interface ClientToServer {}

interface ServerToClient {
	sync(payloads: unknown[]): void;
}

export const PlayerDataNetwork = Networking.createEvent<ClientToServer, ServerToClient>();
