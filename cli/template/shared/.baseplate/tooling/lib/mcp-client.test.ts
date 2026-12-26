import assert from "node:assert/strict";
import test from "node:test";
import { connect } from "./mcp-client.ts";

const SERVER = `
const say = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
	const { id, method, params } = JSON.parse(line);
	if (method === "initialize") say({ id, result: {} });
	if (method !== "tools/call") return;
	if (params.name === "echo") say({ id, result: { content: [{ type: "text", text: params.arguments.text }] } });
	if (params.name === "refuse") say({ id, result: { isError: true, content: [{ type: "text", text: "not now" }] } });
	if (params.name === "quit") process.exit(1);
});`;
const server = { command: process.execPath, args: ["-e", SERVER] };

test("a tool's answer comes back whole, and a refusal, a silence and a stop as an error", async () => {
	const client = await connect(server, 2000);
	const long = "é".repeat(300_000);
	assert.deepEqual(await client.call("echo", { text: long }), [{ type: "text", text: long }]);
	await assert.rejects(client.call("refuse", {}), /not now/);
	await assert.rejects(client.call("ignore", {}), /no answer within 2 seconds/);
	await assert.rejects(client.call("quit", {}), /stopped/);
	client.close();
});

test("a server that isn't there is an error", async () => {
	await assert.rejects(connect({ command: "no-such-server", args: [] }, 2000));
});
