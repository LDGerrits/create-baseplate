import assert from "node:assert/strict";
import { test } from "node:test";
import { download, PAUSES } from "./download.ts";

test("a download is tried again after what often passes, not after a missing file, and says why it gave up", async (t) => {
	PAUSES.fill(0);
	const network = t.mock.method(globalThis, "fetch");
	const tries = async (...answers: (number | Error)[]) => {
		network.mock.resetCalls();
		network.mock.mockImplementation(() => {
			const answer = answers[Math.min(network.mock.callCount(), answers.length - 1)] ?? 200;
			return typeof answer === "number"
				? Promise.resolve(new Response("types", { status: answer }))
				: Promise.reject(answer);
		});
		const said = await download("https://example.com/file").then(
			async (response) => `${response.status} ${await response.text()}`,
			(error: Error) => error.message,
		);
		return [said, network.mock.callCount()];
	};
	assert.deepEqual(await tries(200), ["200 types", 1]);
	assert.deepEqual(await tries(503, new TypeError("fetch failed"), 200), ["200 types", 3]);
	assert.deepEqual(await tries(429, 200), ["200 types", 2]);
	assert.deepEqual(await tries(404), ["404 types", 1]);
	assert.deepEqual(await tries(503), ["503 types", 3]);
	assert.deepEqual(await tries(new TypeError("fetch failed")), ["fetch failed", 3]);
});
