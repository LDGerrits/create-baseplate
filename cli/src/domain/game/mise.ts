import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import spawn from "cross-spawn";
import { run } from "../../base/run.ts";

const MISE_DOCS = "https://mise.jdx.dev/getting-started.html";

function installedOffPath(home = os.homedir(), env = process.env): string[] {
	return process.platform === "win32"
		? [path.join(env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "Microsoft", "WinGet", "Links")]
		: [path.join(home, ".local", "bin")];
}

const runs = () => spawn.sync("mise", ["--version"]).status === 0;

export function findMise(): { found: boolean; addedToPath?: string } {
	if (runs()) return { found: true };
	const exe = process.platform === "win32" ? "mise.exe" : "mise";
	const folder = installedOffPath().find((dir) => fs.existsSync(path.join(dir, exe)));
	if (folder === undefined) return { found: false };
	process.env.PATH = `${folder}${path.delimiter}${process.env.PATH ?? ""}`;
	return runs() ? { found: true, addedToPath: folder } : { found: false };
}

export const isMiseInstalled = () => findMise().found;

export const miseInstallCommand = (platform = process.platform) =>
	platform === "win32" ? "winget install jdx.mise" : "curl https://mise.run | sh";

export const noMiseMessage = (platform = process.platform) =>
	`mise isn't installed, so nothing was installed. Install it with \`${miseInstallCommand(platform)}\` (or see ${MISE_DOCS}), then run the next steps.`;

export async function installMise(dir: string): Promise<string | undefined> {
	const error =
		process.platform === "win32"
			? await run(
					"winget",
					["install", "--exact", "--id", "jdx.mise", "--accept-source-agreements", "--accept-package-agreements"],
					dir,
				)
			: await run("sh", ["-c", "curl -fsSL https://mise.run | sh"], dir);
	return error;
}

/** mise retries HTTP errors itself but not a body that arrived and doesn't match its checksum. */
const TRANSIENT =
	/Checksum mismatch|provenance verification failed|timed out|connection (?:reset|closed|refused)|error sending request|ECONNRESET|ETIMEDOUT|EAI_AGAIN|\b(?:429|502|503|504)\b|rate limit/i;

/** Nothing answered at all: no network, no DNS or a firewall. mise has tried for 20 seconds by then. */
const UNREACHABLE = /client error \(Connect\)|dns error/;

export const isDownloadFailure = (output: string) => TRANSIENT.test(output) && !UNREACHABLE.test(output);

export const mismatchedDownloads = (output: string) =>
	[...output.matchAll(/Checksum mismatch for file (.+?):?\s*$/gm)].map((match) => (match[1] ?? "").trim());

const expandHome = (file: string) => (file.startsWith("~/") ? path.join(os.homedir(), file.slice(2)) : file);

export const dropBadDownloads = (output: string) => {
	for (const file of mismatchedDownloads(output)) fs.rmSync(expandHome(file), { force: true });
};

export const RETRY_DELAYS_MS = [2000, 6000];

export async function retryDownloads<T>(
	attempt: () => Promise<T>,
	errorOf: (outcome: T) => string | undefined,
	wait: (ms: number) => Promise<unknown> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
	onRetry: () => void = () => {},
): Promise<T> {
	let outcome = await attempt();
	for (const delay of RETRY_DELAYS_MS) {
		const error = errorOf(outcome);
		if (error === undefined || !isDownloadFailure(error)) return outcome;
		onRetry();
		dropBadDownloads(error);
		await wait(delay);
		outcome = await attempt();
	}
	return outcome;
}

export async function runMise(
	args: string[],
	dir: string,
	wait?: (ms: number) => Promise<unknown>,
): Promise<string | undefined> {
	const error = await retryDownloads(
		() => run("mise", args, dir),
		(error) => error,
		wait,
	);
	if (error === undefined || !UNREACHABLE.test(error)) return error;
	const first = error.split("\n").find((line) => UNREACHABLE.test(line));
	return `mise couldn't reach the network: is this machine online, and does a proxy or firewall let it through?\n${first}`;
}
