// What r-interface play left out of the pictures (a mesh, texture or GUI image it couldn't get), so a picture
// missing something says why.

/** The `times.notDrawn` of a session's `stats`: what was left out, and why, the most often first. */
export interface NotDrawn {
	reasons?: { kind: string; count: number; reason: string }[];
}

const REFUSED = /HTTP (401|403)\b/;
/** The mesh and texture of the head of the character Roblox gives a player. */
const HEAD = /\?id=(123480233606534|111092388570647)\b/;
/** The picture on a new SpawnLocation, which Studio for macOS doesn't have. */
const SPAWN = "rbxasset://textures/SpawnLocation.png";

/** What's missing, without the picture on a new SpawnLocation: Roblox's own, and not worth a line each time. */
export const worthTelling = (missing: string[]) => missing.filter((each) => !each.includes(SPAWN));

/** The lines that tell what's missing, and how to get the private assets drawn. */
export function leftOutReport(notDrawn: NotDrawn | undefined, keySet: boolean): string[] {
	const reasons = worthTelling((notDrawn?.reasons ?? []).map(({ reason }) => reason));
	const isHead = (reason: string) => !keySet && HEAD.test(reason) && REFUSED.test(reason);
	const lines = reasons.some(isHead)
		? [
				"! the player has no head in the pictures: to draw it, set ROBLOX_ASSET_DELIVERY_API_KEY in .env (mise run doc keys)",
			]
		: [];
	const others = reasons.filter((each) => !isHead(each));
	if (others.length === 0) return lines;
	lines.push("! not drawn in the pictures (the game itself runs as before):", ...others.map((each) => `  ${each}`));
	if (others.some((each) => REFUSED.test(each))) {
		lines.push(
			keySet
				? "  ROBLOX_ASSET_DELIVERY_API_KEY is set, but its account can't read the assets refused with 401 or 403"
				: "  To draw private assets (401 or 403), set ROBLOX_ASSET_DELIVERY_API_KEY in .env (mise run doc keys)",
		);
	}
	return lines;
}
