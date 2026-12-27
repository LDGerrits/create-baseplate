// Who goes first when several processes want what only a few can have at once: the build folders of a game,
// or the machine's cores and memory. Each keeps a ticket, a file named after its process that holds the time
// it asked, and goes when few enough of those before it are still there. A ticket whose process is gone
// counts for nothing, however that process ended.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Set for what runs inside a turn, which would otherwise wait for the turn it is part of. */
const HELD = "BASEPLATE_TURN";
const BEAT_MS = 20_000;
// Longer than any run that keeps its process from touching its ticket. After it, another process has the number.
const FORGOTTEN_MS = 30 * 60_000;
const LOOK_MS = 200;

export const isRunning = (pid: number) => {
	try {
		return process.kill(pid, 0);
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
};

/** Whether the ticket's process still runs: its number may have gone to another since, or since a restart. */
function isLive(file: string, pid: number): boolean {
	const touched = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs;
	if (touched === undefined) return false;
	const now = Date.now();
	return touched > now - FORGOTTEN_MS && touched > now - os.uptime() * 1000 && isRunning(pid);
}

/** The processes before this one, oldest first, that still hold or want a turn. */
function before(folder: string, asked: number): number[] {
	const others: { pid: number; at: number }[] = [];
	for (const name of fs.readdirSync(folder)) {
		const pid = Number(name);
		if (!Number.isInteger(pid) || pid === process.pid) continue;
		const file = path.join(folder, name);
		if (!isLive(file, pid)) {
			try {
				fs.rmSync(file, { force: true });
			} catch {
				// On Windows another process that waits may be removing it.
			}
			continue;
		}
		let at = 0;
		try {
			// Empty while its process is writing the time, which may be before this one's.
			at = Number(fs.readFileSync(file, "utf8"));
		} catch {
			continue;
		}
		if (at < asked || (at === asked && pid < process.pid)) others.push({ pid, at });
	}
	return others.sort((a, b) => a.at - b.at).map(({ pid }) => pid);
}

/**
 * Waits until fewer than `places` are before this process, and keeps its place until it ends. Says whether it
 * waited. A folder it can't write to makes it go at once.
 */
export async function takeTurn(
	folder: string,
	places: number,
	onWait: (before: number[]) => void = () => {},
): Promise<boolean> {
	const ticket = path.join(folder, `${process.pid}`);
	let asked: number;
	try {
		fs.mkdirSync(folder, { recursive: true });
		fs.writeFileSync(ticket, "");
		asked = Date.now();
		fs.writeFileSync(ticket, `${asked}`);
	} catch {
		return false;
	}
	process.on("exit", () => fs.rmSync(ticket, { force: true }));
	setInterval(() => {
		const now = new Date();
		fs.utimes(ticket, now, now, () => {});
	}, BEAT_MS).unref();
	for (let waited = false; ; waited = true) {
		let others: number[];
		try {
			others = before(folder, asked);
		} catch {
			return waited;
		}
		if (others.length < places) return waited;
		if (!waited) onWait(others);
		await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
	}
}

export const inTurn = () => process.env[HELD] !== undefined;

const GB = 1024 ** 3;

/**
 * How many checks a machine does at once: a big game's keeps two to three cores busy and takes up to 4 GB. Eight
 * of those on ten cores ended sooner in turns of five, all together too, than all at once.
 */
export const checksAtOnce = (cores = os.availableParallelism(), memory = os.totalmem()) =>
	Math.max(1, Math.floor(Math.min(cores / 2, memory / (4 * GB))));

/**
 * Waits while this machine runs as many checks as it has room for, of whichever games and worktrees, and says
 * whether it did. CI gives each job a machine of its own. What this process starts from here on is part of its turn.
 */
export async function takeMachineTurn(): Promise<boolean> {
	if (inTurn()) return false;
	process.env[HELD] = "1";
	if ((process.env.CI ?? "") !== "") return false;
	const places = checksAtOnce();
	const folder = path.join(os.homedir(), ".cache", "create-baseplate", "checks");
	return takeTurn(folder, places, (others) => {
		const ahead = others.length - places;
		console.log(
			`This machine runs ${places === 1 ? "another check" : `${places} other checks`}, as many as it has room for: waiting for a turn${ahead > 0 ? `, after ${ahead} more` : ""}.`,
		);
	});
}
