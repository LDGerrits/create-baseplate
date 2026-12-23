import assert from "node:assert/strict";
import { test } from "node:test";
import { errorsIn } from "./lsp.ts";

const REPLY = `const body = JSON.stringify({ jsonrpc: "2.0", id: 1, result: { capabilities: {} } });
process.stdin.once("data", () => process.stdout.write("Content-Length: " + body.length + "\\r\\n\\r\\n" + body, () => process.exit(3)));`;

const SLOW = `const say = (message) => {
	const body = JSON.stringify({ jsonrpc: "2.0", ...message });
	process.stdout.write("Content-Length: " + body.length + "\\r\\n\\r\\n" + body);
};
process.stdin.resume();
say({ id: 1, result: { capabilities: {} } });
let said = 0;
setInterval(() => {
	said += 1;
	const done = said === 8;
	say(done ? { method: "textDocument/publishDiagnostics", params: { uri: process.argv[1], diagnostics: [] } } : { method: "window/logMessage", params: {} });
}, 700);`;

test("a language server that keeps answering gets the time it needs, and a silent one doesn't", async () => {
	const file = import.meta.filename;
	const server = (args: string[]) => ({ command: process.execPath, args, cwd: process.cwd() });
	const read = (args: string[]) => errorsIn(server(args), [file], () => "typescript", 5000);
	await Promise.all([
		read(["-e", SLOW, import.meta.url]).then((errors) => assert.deepEqual(errors, [])),
		assert.rejects(read(["-e", "process.stdin.resume()"]), /didn't finish in 5 s.*says nothing about the code/),
	]);
});

test("a language server that stops while it reads the files fails with its exit, without waiting for the timeout", async () => {
	const server = { command: process.execPath, args: ["-e", REPLY], cwd: process.cwd() };
	await assert.rejects(
		errorsIn(server, new Array(200).fill(import.meta.filename), () => "typescript"),
		/stopped before it finished \(exit 3\)/,
	);
});
