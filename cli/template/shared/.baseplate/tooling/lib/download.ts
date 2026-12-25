import { setTimeout as pause } from "node:timers/promises";

/** How long to wait before each new try, in milliseconds. */
export const PAUSES = [1000, 3000];

const passes = (status: number) => status >= 500 || status === 429;

/** Fetches a file whole, and tries again when the network or the server fails in a way that often passes. */
export async function download(url: string): Promise<Response> {
	for (const wait of PAUSES) {
		try {
			const response = await fetch(url);
			if (!passes(response.status)) return new Response(await response.arrayBuffer(), { status: response.status });
		} catch {}
		await pause(wait);
	}
	return fetch(url);
}
