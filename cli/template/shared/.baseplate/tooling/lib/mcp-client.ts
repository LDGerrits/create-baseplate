// As much of an MCP client as a task needs to use Studio's server: it starts the server, calls tools and stops it.
import { spawn } from "node:child_process";

export interface Content {
	type: string;
	text?: string;
	/** A picture, in base64. */
	data?: string;
	mimeType?: string;
}
interface Answer {
	id?: number;
	result?: { content?: Content[]; isError?: boolean };
	error?: { message?: string };
}
export interface Client {
	call: (tool: string, args: object) => Promise<Content[]>;
	close: () => void;
}

/** Fails when the server can't start, stops, says no, or takes longer than `patience` over one answer. */
export async function connect(server: { command: string; args: string[] }, patience: number): Promise<Client> {
	const child = spawn(server.command, server.args, { stdio: ["pipe", "pipe", "ignore"] });
	const waiting = new Map<number, { done: (answer: Answer) => void; fail: (error: Error) => void }>();
	const failAll = (error: Error) => {
		for (const { fail } of waiting.values()) fail(error);
	};
	child.on("error", failAll);
	child.stdin.on("error", failAll);
	child.on("exit", () => failAll(new Error("the MCP server stopped")));

	let pending = "";
	child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
		const lines = (pending + chunk).split("\n");
		pending = lines.pop() ?? "";
		for (const line of lines) {
			try {
				const answer = JSON.parse(line) as Answer;
				waiting.get(answer.id ?? -1)?.done(answer);
			} catch {}
		}
	});

	let asked = 0;
	const send = (message: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
	const ask = (method: string, params: object) => {
		const id = ++asked;
		let timer: NodeJS.Timeout | undefined;
		return new Promise<Answer>((done, fail) => {
			timer = setTimeout(() => fail(new Error(`no answer within ${patience / 1000} seconds`)), patience);
			waiting.set(id, { done, fail });
			send({ id, method, params });
		}).finally(() => {
			clearTimeout(timer);
			waiting.delete(id);
		});
	};
	const close = () => void child.kill();
	try {
		const clientInfo = { name: "baseplate", version: "1" };
		await ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo });
	} catch (error) {
		close();
		throw error;
	}
	send({ method: "notifications/initialized" });
	return {
		close,
		call: async (tool, args) => {
			const { result, error } = await ask("tools/call", { name: tool, arguments: args });
			const content = result?.content ?? [];
			if (error !== undefined || result?.isError === true)
				throw new Error(error?.message ?? content.map(({ text }) => text ?? "").join("\n"));
			return content;
		},
	};
}
