// What r-interface play left out of the pictures (a mesh, texture or GUI image it couldn't get), which it prints apart from
// the game's output, so a picture missing something says why.

export interface LeftOut {
	what: string;
	why: string;
}

const LINE = /(?:asset left out of the world|image left out of the GUI): (.+?): (.+)$/;
const REFUSED = /HTTP (401|403)\b/;

export function leftOutIn(line: string): LeftOut | undefined {
	const match = LINE.exec(line);
	return match?.[1] && match[2] ? { what: match[1], why: match[2] } : undefined;
}

/** The lines that tell what's missing, each once, and how to get the private assets drawn. */
export function leftOutReport(all: readonly LeftOut[], keySet: boolean): string[] {
	if (all.length === 0) return [];
	const seen = new Set<string>();
	const lines = ["! not drawn in the pictures (the game itself runs as before):"];
	let refused = false;
	for (const { what, why } of all) {
		if (seen.has(`${what}\n${why}`)) continue;
		seen.add(`${what}\n${why}`);
		const asked = REFUSED.test(why);
		refused ||= asked;
		lines.push(`  ${what}: ${asked ? `Roblox won't send it without a key (${REFUSED.exec(why)?.[0]})` : why}`);
	}
	if (refused) {
		lines.push(
			keySet
				? "  ROBLOX_ASSET_DELIVERY_API_KEY is set, but its account can't read these assets"
				: "  To draw private assets, set ROBLOX_ASSET_DELIVERY_API_KEY in .env (see .env.example)",
		);
	}
	return lines;
}
