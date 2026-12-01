import { describe, expect, it } from "@rbxts/jest-globals";
import { DEFAULT_PLAYER_DATA, type PlayerData } from "../shared/player-data";
import { PlayerDataSender } from "./player-data-sender";

// A Player can't be made in a spec.
const fakePlayer = (userId: number) => ({ UserId: userId }) as unknown as Player;

/** A sender whose frames the spec ends by hand, and what it sent. */
function sender() {
	const sent: Array<[player: Player, data: Readonly<PlayerData>]> = [];
	const frames: Array<() => void> = [];
	const sending = new PlayerDataSender(
		(player, data) => sent.push([player, data]),
		(callback) => frames.push(callback),
	);
	const endFrame = () => {
		const ending = [...frames];
		frames.clear();
		for (const callback of ending) callback();
	};
	return { sending, sent, endFrame };
}

describe("PlayerDataSender", () => {
	it("sends nothing until the frame ends", () => {
		const { sending, sent } = sender();
		sending.queue(fakePlayer(1), DEFAULT_PLAYER_DATA);
		expect(sent).toEqual([]);
	});

	it("sends a player only the latest of the copies queued in a frame", () => {
		const { sending, sent, endFrame } = sender();
		const player = fakePlayer(1);
		const latest = { ...DEFAULT_PLAYER_DATA, coins: 3 };
		sending.queue(player, { ...DEFAULT_PLAYER_DATA, coins: 1 });
		sending.queue(player, { ...DEFAULT_PLAYER_DATA, coins: 2 });
		sending.queue(player, latest);
		endFrame();
		expect(sent).toEqual([[player, latest]]);
	});

	it("sends each player their own copy", () => {
		const { sending, sent, endFrame } = sender();
		const one = fakePlayer(1);
		const two = fakePlayer(2);
		const ones = { ...DEFAULT_PLAYER_DATA, coins: 1 };
		const twos = { ...DEFAULT_PLAYER_DATA, coins: 2 };
		sending.queue(one, ones);
		sending.queue(two, twos);
		endFrame();
		expect(sent.size()).toBe(2);
		expect(sent).toContainEqual([one, ones]);
		expect(sent).toContainEqual([two, twos]);
	});

	it("sends again in a later frame", () => {
		const { sending, sent, endFrame } = sender();
		const player = fakePlayer(1);
		sending.queue(player, DEFAULT_PLAYER_DATA);
		endFrame();
		const later = { ...DEFAULT_PLAYER_DATA, coins: 1 };
		sending.queue(player, later);
		endFrame();
		expect(sent).toEqual([
			[player, DEFAULT_PLAYER_DATA],
			[player, later],
		]);
	});

	it("doesn't send to a player it was told to forget", () => {
		const { sending, sent, endFrame } = sender();
		const player = fakePlayer(1);
		sending.queue(player, DEFAULT_PLAYER_DATA);
		sending.forget(player);
		endFrame();
		expect(sent).toEqual([]);
	});
});
