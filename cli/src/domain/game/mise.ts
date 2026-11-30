import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import spawn from "cross-spawn";
import { run } from "../../base/run.ts";

const MISE_DOCS = "https://mise.jdx.dev/getting-started.html";

/** Where mise's own installers put it, for a mise installed in this session or not yet on the PATH. */
function installedOffPath(home = os.homedir(), env = process.env): string[] {
	return process.platform === "win32"
		? [path.join(env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "Microsoft", "WinGet", "Links")]
		: [path.join(home, ".local", "bin")];
}

const runs = () => spawn.sync("mise", ["--version"]).status === 0;

/**
 * Whether mise runs. A mise its installer just put in a folder this shell doesn't search yet is found
 * there, and that folder is added to this process's PATH, so every later step and the commit hook find
 * it. Returns that folder, when it had to be added.
 */
export function findMise(): { found: boolean; addedToPath?: string } {
	if (runs()) return { found: true };
	const exe = process.platform === "win32" ? "mise.exe" : "mise";
	const folder = installedOffPath().find((dir) => fs.existsSync(path.join(dir, exe)));
	if (folder === undefined) return { found: false };
	process.env.PATH = `${folder}${path.delimiter}${process.env.PATH ?? ""}`;
	return runs() ? { found: true, addedToPath: folder } : { found: false };
}

export const isMiseInstalled = () => findMise().found;

/** The command that installs mise on this platform, as mise's docs give it. */
export const miseInstallCommand = (platform = process.platform) =>
	platform === "win32" ? "winget install jdx.mise" : "curl https://mise.run | sh";

/** What to tell someone without mise: the command, so an agent can run it too, and the docs. */
export const noMiseMessage = (platform = process.platform) =>
	`mise isn't installed, so nothing was installed. Install it with \`${miseInstallCommand(platform)}\` (or see ${MISE_DOCS}), then run the next steps.`;

/** Runs mise's installer. Returns the error, if any; `findMise` then finds where it put mise. */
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

/**
 * What a download gone wrong in flight looks like in mise's or pnpm's output: a truncated or garbled
 * file fails its checksum, an attestation lookup fails, a connection drops. mise retries HTTP errors
 * itself but not a body that arrived and doesn't match, so these are worth running again.
 */
const TRANSIENT =
	/Checksum mismatch|provenance verification failed|timed out|connection (?:reset|closed|refused)|error sending request|ECONNRESET|ETIMEDOUT|EAI_AGAIN|\b(?:429|502|503|504)\b|rate limit/i;

/** Whether a failed mise step failed the way a bad download does, which running it again can fix. */
export const isDownloadFailure = (output: string) => TRANSIENT.test(output);

/** The downloads mise kept after a checksum mismatch, which a retry must not reuse. */
export const mismatchedDownloads = (output: string) =>
	[...output.matchAll(/Checksum mismatch for file (.+?):?\s*$/gm)].map((match) => (match[1] ?? "").trim());

const expandHome = (file: string) => (file.startsWith("~/") ? path.join(os.homedir(), file.slice(2)) : file);

/** Deletes the downloads a failed step names as failing their checksum. */
export const dropBadDownloads = (output: string) => {
	for (const file of mismatchedDownloads(output)) fs.rmSync(expandHome(file), { force: true });
};

/** The waits before each retry of a step that failed the way a bad download does. */
export const RETRY_DELAYS_MS = [2000, 6000];

/**
 * Runs `mise <args>`, and runs it again, up to twice more, when it failed the way a bad download
 * does, after deleting any download that failed its checksum. Returns the last error, if any.
 */
export async function runMise(
	args: string[],
	dir: string,
	wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<string | undefined> {
	let error = await run("mise", args, dir);
	for (const delay of RETRY_DELAYS_MS) {
		if (error === undefined || !isDownloadFailure(error)) return error;
		dropBadDownloads(error);
		await wait(delay);
		error = await run("mise", args, dir);
	}
	return error;
}
