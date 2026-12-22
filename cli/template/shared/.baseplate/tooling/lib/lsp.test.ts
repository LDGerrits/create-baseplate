import assert from "node:assert/strict";
import { test } from "node:test";
import { errorsIn } from "./lsp.ts";

const REPLY = `const body = JSON.stringify({ jsonrpc: "2.0", id: 1, result: { capabilities: {} } });
process.stdin.once("data", () => process.stdout.write("Content-Length: " + body.length + "\\r\\n\\r\\n" + body, () => process.exit(3)));`;

test("a language server that stops while it reads the files fails with its exit, without waiting for the timeout", async () => {
	const server = { command: process.execPath, args: ["-e", REPLY], cwd: process.cwd() };
	await assert.rejects(
		errorsIn(server, new Array(200).fill(import.meta.filename), () => "typescript"),
		/stopped before it finished \(exit 3\)/,
	);
});
