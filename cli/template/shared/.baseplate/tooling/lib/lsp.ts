import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
// cross-spawn finds a server on Windows without a shell, which would split paths with spaces.
import spawn from "cross-spawn";
import { outOfTime } from "./unfinished.ts";

export interface Diagnostic {
	uri: string;
	line: number;
	character: number;
	message: string;
	code: string;
}

export interface Server {
	command: string;
	args: string[];
	cwd: string;
	/** What the server reads from the client's settings (`workspace/configuration`), as VS Code nests them. */
	settings?: Record<string, unknown>;
	initializationOptions?: Record<string, unknown>;
}

interface Message {
	id?: number | string;
	method?: string;
	params?: unknown;
	result?: unknown;
	error?: { message: string };
}

export function nestSettings(flat: Record<string, unknown>): Record<string, unknown> {
	const nested: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(flat)) {
		const parts = key.split(".");
		let at = nested;
		for (const part of parts.slice(0, -1)) {
			if (typeof at[part] !== "object" || at[part] === null) at[part] = {};
			at = at[part] as Record<string, unknown>;
		}
		at[parts.at(-1) ?? key] = value;
	}
	return nested;
}

const section = (settings: Record<string, unknown>, name: string | undefined): unknown =>
	name === undefined
		? settings
		: (name
				.split(".")
				.reduce<unknown>(
					(at, key) => (typeof at === "object" && at !== null ? (at as Record<string, unknown>)[key] : undefined),
					settings,
				) ?? null);

/** A language server that went quiet: this machine had no time for it, or it hangs; no file is the cause. */
export class ServerSilent extends Error {}

/** Runs `work` with a language server, and fails when the server stops first or says nothing for `silentMs`. */
async function whileUp<T>(child: ChildProcess, name: string, silentMs: number, work: () => Promise<T>): Promise<T> {
	const down = new Promise<never>((_, reject) => {
		// Writing to a server that stopped fails too, and says less than its exit.
		child.stdin?.on("error", () => {});
		child.once("error", reject);
		child.once("exit", (code, signal) =>
			reject(new Error(`${name} stopped before it finished (${signal ?? `exit ${code}`}).`)),
		);
		const silent = setTimeout(
			() => reject(new ServerSilent(outOfTime(`${name}, with files left to read,`, silentMs / 1000))),
			silentMs,
		).unref();
		child.stdout?.on("data", () => silent.refresh());
	});
	try {
		return await Promise.race([work(), down]);
	} finally {
		child.kill();
	}
}

/**
 * Opens `files` in a language server as an editor does and returns the errors it shows in them: by
 * pull where the server offers it, else from what it publishes, once every file has had its turn.
 */
export async function errorsIn(
	server: Server,
	files: string[],
	languageOf: (file: string) => string,
	silentMs = 120_000,
) {
	const child = spawn(server.command, server.args, {
		cwd: server.cwd,
		stdio: ["pipe", "pipe", "ignore"],
	});
	const published = new Map<string, Diagnostic[]>();
	let onPublished = () => {};
	const waiting = new Map<number, (message: Message) => void>();
	let nextId = 0;
	const send = (message: Message) => {
		const body = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...message }));
		child.stdin?.write(`Content-Length: ${body.length}\r\n\r\n`);
		child.stdin?.write(body);
	};
	const request = (method: string, params: unknown) =>
		new Promise<Message>((resolve) => {
			nextId += 1;
			waiting.set(nextId, resolve);
			send({ id: nextId, method, params });
		});
	const settings = server.settings ?? {};
	const toDiagnostics = (
		uri: string,
		list: {
			severity?: number;
			range: { start: { line: number; character: number } };
			message: string;
			code?: unknown;
		}[],
	) =>
		list
			.filter((item) => item.severity === 1)
			.map((item) => ({
				uri,
				line: item.range.start.line + 1,
				character: item.range.start.character + 1,
				message: item.message.split("\n")[0] ?? item.message,
				code: String(item.code ?? ""),
			}));
	readMessages(child, (message) => {
		if (message.method === "textDocument/publishDiagnostics") {
			const { uri, diagnostics } = message.params as { uri: string; diagnostics: Parameters<typeof toDiagnostics>[1] };
			published.set(uri, toDiagnostics(uri, diagnostics));
			onPublished();
		} else if (message.method !== undefined && message.id !== undefined) {
			const items = (message.params as { items?: { section?: string }[] } | undefined)?.items ?? [];
			send({
				id: message.id,
				result:
					message.method === "workspace/configuration" ? items.map((item) => section(settings, item.section)) : null,
			});
		} else if (typeof message.id === "number") {
			waiting.get(message.id)?.(message);
			waiting.delete(message.id);
		}
	});
	const root = pathToFileURL(server.cwd).href;
	return whileUp(child, server.command, silentMs, async () => {
		const init = await request("initialize", {
			processId: process.pid,
			rootUri: root,
			workspaceFolders: [{ uri: root, name: "game" }],
			capabilities: {
				workspace: { configuration: true, didChangeWatchedFiles: { dynamicRegistration: true } },
				textDocument: { publishDiagnostics: {}, diagnostic: {}, synchronization: {} },
			},
			initializationOptions: server.initializationOptions ?? {},
		});
		send({ method: "initialized", params: {} });
		send({ method: "workspace/didChangeConfiguration", params: { settings } });
		const uris = files.map((file) => pathToFileURL(file).href);
		for (const [index, file] of files.entries()) {
			send({
				method: "textDocument/didOpen",
				params: {
					textDocument: {
						uri: uris[index],
						languageId: languageOf(file),
						version: 1,
						text: fs.readFileSync(file, "utf8"),
					},
				},
			});
		}
		const pull = (init.result as { capabilities?: { diagnosticProvider?: unknown } } | undefined)?.capabilities
			?.diagnosticProvider;
		if (pull !== undefined) {
			const errors: Diagnostic[] = [];
			for (const uri of uris) {
				const answer = await request("textDocument/diagnostic", { textDocument: { uri } });
				errors.push(
					...toDiagnostics(
						uri,
						(answer.result as { items?: Parameters<typeof toDiagnostics>[1] } | undefined)?.items ?? [],
					),
				);
			}
			return errors;
		}
		await new Promise<void>((resolve) => {
			onPublished = () => {
				if (uris.every((uri) => published.has(uri))) resolve();
			};
			onPublished();
		});
		return [...published.values()].flat();
	});
}

function readMessages(child: ChildProcess, onMessage: (message: Message) => void) {
	let buffer = Buffer.alloc(0);
	child.stdout?.on("data", (chunk: Buffer) => {
		buffer = Buffer.concat([buffer, chunk]);
		for (;;) {
			const end = buffer.indexOf("\r\n\r\n");
			if (end < 0) return;
			const length = Number(/Content-Length: (\d+)/i.exec(buffer.subarray(0, end).toString())?.[1] ?? 0);
			if (buffer.length < end + 4 + length) return;
			onMessage(JSON.parse(buffer.subarray(end + 4, end + 4 + length).toString()) as Message);
			buffer = buffer.subarray(end + 4 + length);
		}
	});
}

/**
 * Opens `files` in TypeScript's own server, `tsserver.js` at `server`, as VS Code does, and returns the
 * errors it shows in them and in the tsconfig files they belong to.
 */
export async function tsserverErrors(server: string, cwd: string, files: string[], silentMs = 120_000) {
	const child = spawn(process.execPath, [server, "--disableAutomaticTypingAcquisition"], {
		cwd,
		stdio: ["pipe", "pipe", "ignore"],
	});
	const errors = new Map<string, Diagnostic>();
	let seq = 0;
	let done: (() => void) | undefined;
	const send = (command: string, args: unknown) => {
		seq += 1;
		child.stdin?.write(`${JSON.stringify({ seq, type: "request", command, arguments: args })}\n`);
		return seq;
	};
	readMessages(child, (raw) => {
		const message = raw as { type?: string; event?: string; body?: Record<string, unknown> };
		if (message.type !== "event" || message.body === undefined) return;
		if (message.event === "requestCompleted" && message.body.request_seq === last) done?.();
		const diagnostics = message.body.diagnostics as
			| { start?: { line: number; offset: number }; text: string; code?: number; category?: string }[]
			| undefined;
		const file = (message.body.file ?? message.body.configFile) as string | undefined;
		if (file === undefined || diagnostics === undefined) return;
		for (const item of diagnostics) {
			if (item.category !== "error") continue;
			const error = {
				uri: pathToFileURL(file).href,
				line: item.start?.line ?? 1,
				character: item.start?.offset ?? 1,
				message: item.text.split("\n")[0] ?? item.text,
				code: String(item.code ?? ""),
			};
			errors.set(`${error.uri}:${error.line}:${error.character}:${error.message}`, error);
		}
	});
	for (const file of files) send("open", { file, projectRootPath: cwd });
	const last = send("geterr", { files, delay: 0 });
	return whileUp(child, "tsserver", silentMs, async () => {
		await new Promise<void>((resolve) => {
			done = resolve;
		});
		return [...errors.values()];
	});
}
