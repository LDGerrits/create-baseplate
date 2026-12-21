// What r-interface play left out of the pictures (a mesh, texture or GUI image it couldn't get), so a picture
// missing something says why.

/** The `times.notDrawn` of a session's `stats`: what was left out, and why, the most often first. */
export interface NotDrawn {
	reasons?: { kind: string; count: number; reason: string }[];
}

const REFUSED = /HTTP (401|403)\b/;

/** The lines that tell what's missing, and how to get the private assets drawn. */
export function leftOutReport(notDrawn: NotDrawn | undefined, keySet: boolean): string[] {
	const reasons = (notDrawn?.reasons ?? []).map(({ reason }) => reason);
	if (reasons.length === 0) return [];
	const lines = [
		"! not drawn in the pictures (the game itself runs as before):",
		...reasons.map((each) => `  ${each}`),
	];
	if (reasons.some((each) => REFUSED.test(each))) {
		lines.push(
			keySet
				? "  ROBLOX_ASSET_DELIVERY_API_KEY is set, but its account can't read the assets refused with 401 or 403"
				: "  To draw private assets (401 or 403), set ROBLOX_ASSET_DELIVERY_API_KEY in .env (see .env.example)",
		);
	}
	return lines;
}
