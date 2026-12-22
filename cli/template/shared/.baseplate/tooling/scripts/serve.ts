import type { ChildProcess } from "node:child_process";
import net from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import spawn from "cross-spawn";
import { readJson } from "../lib/game.ts";

const ROJO_PORT = 34872;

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
	const usual = Number(readJson(project).servePort ?? ROJO_PORT);
	let port = usual;
	while (await listens(port)) port++;
	if (port !== usual) {
		console.log(`Port ${usual} is taken, such as by another game's Rojo: enter ${port} in the Rojo plugin in Studio.`);
	}

	return new Promise((resolve) => {
		const running = new Set<ChildProcess>();
		let stopping = false;
		let code = 0;
		const start = ([command = "", ...args]: string[], onExit: (status: number | null) => void) => {
			const child = spawn(command, args, { stdio: "inherit" });
			running.add(child);
			child.once("exit", (status) => {
				running.delete(child);
				onExit(status);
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
			if (stopping) return;
			let served = false;
			const child = start([rojo, "serve", project, "--port", String(port)], (status) => {
				// Rojo before 7.8 crashes when a folder it serves is deleted, with the exit code of a failed start.
				if (stopping || !served || status !== 1) return stop(status);
				console.log("Rojo stopped, so it starts again: press Connect in the Rojo plugin in Studio.");
				setTimeout(startRojo, 500);
			});
			while (!served && running.has(child)) {
				await sleep(200);
				served = await listens(port);
			}
		};
		// Sent to this process alone, as each-place.ts passes them on; Ctrl+C reaches the commands through the terminal.
		for (const signal of ["SIGTERM", "SIGHUP"]) process.once(signal, () => stop(null));
		for (const command of other) start(command, stop);
		void startRojo();
	});
}
