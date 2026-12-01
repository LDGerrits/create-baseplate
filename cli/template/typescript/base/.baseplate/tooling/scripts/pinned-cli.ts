// Runs the create-baseplate this game pins (`version` in .baseplate/project.json), which renders the game
// as that version's template makes it. BASEPLATE_CLI runs another build of it instead: a checkout's
// cli/dist/index.js, for a version not on npm.
import { spawnSync } from "node:child_process";
import { readRecord } from "../hooks/game.ts";

export const pinnedVersion = (): string | undefined => (readRecord() as { version?: string } | undefined)?.version;

/** Runs `create-baseplate <args>` at `version`, its output on this terminal, or returned with `capture`. */
export function runCreateBaseplate(version: string, args: string[], capture = false) {
	const stdio: ["inherit", "inherit" | "pipe", "inherit"] = ["inherit", capture ? "pipe" : "inherit", "inherit"];
	const build = process.env.BASEPLATE_CLI ?? "";
	return build === ""
		? spawnSync("pnpm", ["dlx", `create-baseplate@${version}`, ...args], {
				encoding: "utf8",
				stdio,
				shell: process.platform === "win32",
			})
		: spawnSync(process.execPath, [build, ...args], { encoding: "utf8", stdio });
}

/** Why a run of `version` that failed may not have started: pnpm couldn't fetch it. Undefined when it can, or BASEPLATE_CLI is set. */
export function fetchProblem(version: string): string | undefined {
	if ((process.env.BASEPLATE_CLI ?? "") !== "") return undefined;
	const view = spawnSync("pnpm", ["view", `create-baseplate@${version}`, "version"], {
		stdio: "ignore",
		shell: process.platform === "win32",
	});
	return view.status === 0
		? undefined
		: `Couldn't fetch create-baseplate@${version}: pnpm needs the network the first time it runs a version, and the version must be published on npm. To run a build of it instead, set BASEPLATE_CLI to its dist/index.js.`;
}
