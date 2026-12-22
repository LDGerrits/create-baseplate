import type { ChildProcess } from "node:child_process";
import net from "node:net";
import spawn from "cross-spawn";
import { readJson } from "../lib/game.ts";

const ROJO_PORT = 34872;
/** A Rojo that crashes this soon after it began to serve, this many times in a row, isn't started again. */
const SOON_MS = 10_000;
const MOST_CRASHES = 5;

const listens = (port: number) =>
	new Promise<boolean>((resolve) => {
		const socket = net.connect(port, "127.0.0.1", () => {
			socket.destroy();
			resolve(true);
		});
		socket.once("error", () => resolve(false));
	});

/** Serves the project with Rojo, beside the `other` commands, until one of them ends; returns the exit code. */
export async function serve(rojo: string, project: string, other: string[][] = []): Promise<number> {
	let told = Number(readJson(project).servePort ?? ROJO_PORT);
	let port = told;

	return new Promise((resolve) => {
		const running = new Set<ChildProcess>();
		let stopping = false;
		let code = 0;
		let crashes = 0;
		const start = (
			[command = "", ...args]: string[],
			onEnd: (status: number | null) => void,
			stdout: "inherit" | "pipe" = "inherit",
		) => {
			const child = spawn(command, args, { stdio: ["inherit", stdout, "inherit"] });
			running.add(child);
			child.once("close", (status) => {
				running.delete(child);
				onEnd(status);
			});
			return child;
		};
		const stop = (status: number | null) => {
			stopping = true;
			if (status !== null && status !== 0) code = status;
			for (const child of running) child.kill();
			if (running.size === 0) resolve(code);
		};
		const startRojo = async () => {
			while (await listens(port)) port++;
			if (stopping) return;
			if (port !== told) {
				console.log(
					`Port ${told} is taken, such as by another game's Rojo: enter ${port} in the Rojo plugin in Studio.`,
				);
				told = port;
			}
			let servedAt: number | undefined;
			const onEnd = async (status: number | null) => {
				// Rojo before 7.8 crashes when a folder it serves is deleted, with the exit code of a failed start.
				if (stopping || status !== 1) return stop(status);
				if (servedAt === undefined) {
					// Rojo is gone, so whoever listens took the port before it could.
					if (await listens(port)) return startRojo();
					return stop(status);
				}
				crashes = Date.now() - servedAt < SOON_MS ? crashes + 1 : 1;
				if (crashes > MOST_CRASHES) return stop(status);
				console.log("Rojo stopped, so it starts again: press Connect in the Rojo plugin in Studio.");
				setTimeout(startRojo, 500);
			};
			const child = start([rojo, "serve", project, "--port", String(port)], onEnd, "pipe");
			// It names its port once it has it; that something listens there doesn't say it is this Rojo.
			child.stdout?.on("data", (chunk: Buffer) => {
				process.stdout.write(chunk);
				if (chunk.includes(String(port))) servedAt ??= Date.now();
			});
		};
		// Sent to this process alone, as each-place.ts passes them on; Ctrl+C reaches the commands through the terminal.
		for (const signal of ["SIGTERM", "SIGHUP"]) process.once(signal, () => stop(null));
		for (const command of other) start(command, stop);
		void startRojo();
	});
}
