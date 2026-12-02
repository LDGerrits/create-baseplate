import { describe, expect, it } from "@rbxts/jest-globals";
import { GamePassService } from "./game-pass-service";

const VIP_PASS = 2001;

// A Player can't be made in a spec.
const fakePlayer = (userId: number) => ({ UserId: userId }) as unknown as Player;

/** A service that takes the players in `owners` to own every pass. */
const withOwners = (...owners: number[]) => GamePassService.withPassCheck((userId) => owners.includes(userId));

describe("GamePassService", () => {
	it("runs a pass's handler for each player who owns it once they load, and only them", () => {
		const gamePasses = withOwners(1);
		const granted: number[] = [];
		gamePasses.register(VIP_PASS, (player) => granted.push(player.UserId));
		const [owner, other] = [fakePlayer(1), fakePlayer(2)];
		gamePasses.onPlayerLoaded(owner);
		gamePasses.onPlayerLoaded(other);
		expect(granted).toEqual([1]);
		expect(gamePasses.owns(owner, VIP_PASS)).toBe(true);
		expect(gamePasses.owns(other, VIP_PASS)).toBe(false);
	});

	it("runs it for a player who loaded before the pass was registered", () => {
		const gamePasses = withOwners(1);
		const player = fakePlayer(1);
		gamePasses.onPlayerLoaded(player);
		const granted: Player[] = [];
		gamePasses.register(VIP_PASS, (who) => granted.push(who));
		expect(granted).toEqual([player]);
	});

	it("runs it once when a player buys the pass in the game", () => {
		const gamePasses = withOwners();
		const player = fakePlayer(3);
		const granted: Player[] = [];
		gamePasses.register(VIP_PASS, (who) => granted.push(who));
		gamePasses.onPlayerLoaded(player);
		gamePasses.grant(player, VIP_PASS);
		gamePasses.grant(player, VIP_PASS);
		expect(granted).toEqual([player]);
		expect(gamePasses.owns(player, VIP_PASS)).toBe(true);
	});

	it("gives nothing to a player who left before the answer came", () => {
		const gamePasses = withOwners(4);
		const player = fakePlayer(4);
		const granted: Player[] = [];
		gamePasses.register(VIP_PASS, (who) => granted.push(who));
		gamePasses.forget(player);
		gamePasses.grant(player, VIP_PASS);
		expect(granted).toEqual([]);
		expect(gamePasses.owns(player, VIP_PASS)).toBe(false);
	});

	it("refuses a pass registered twice", () => {
		const gamePasses = withOwners();
		gamePasses.register(VIP_PASS, () => {});
		expect(() => {
			gamePasses.register(VIP_PASS, () => {});
		}).toThrow();
	});
});
