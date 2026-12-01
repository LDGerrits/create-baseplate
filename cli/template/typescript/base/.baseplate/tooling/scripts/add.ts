import { spawnSync } from "node:child_process";
import { readRecord } from "../hooks/game.ts";

// Runs the create-baseplate this game pins, which renders the game as that version's template makes it.
// BASEPLATE_CLI runs another build of it instead: a checkout's cli/dist/index.js, for a version not on npm.
const pin = (readRecord() as { version?: string } | undefined)?.version;
if (pin === undefined) {
	console.error("✗ .baseplate/project.json pins no create-baseplate version.");
	process.exit(1);
}
const args = ["add", ...process.argv.slice(2)];
const local = process.env.BASEPLATE_CLI ?? "";
const run =
	local === ""
		? spawnSync("pnpm", ["dlx", `create-baseplate@${pin}`, ...args], {
				stdio: "inherit",
				shell: process.platform === "win32",
			})
		: spawnSync(process.execPath, [local, ...args], { stdio: "inherit" });
if (run.error !== undefined) {
	console.error(`✗ Couldn't run create-baseplate@${pin}: ${run.error.message}`);
	process.exit(1);
}
if (run.status !== 0 && local === "") {
	const fetchable =
		spawnSync("pnpm", ["view", `create-baseplate@${pin}`, "version"], {
			stdio: "ignore",
			shell: process.platform === "win32",
		}).status === 0;
	if (!fetchable)
		console.error(
			`✗ Couldn't fetch create-baseplate@${pin}: pnpm needs the network the first time it runs a version, and the version must be published on npm. To run a build of it instead, set BASEPLATE_CLI to its dist/index.js.`,
		);
}
process.exit(run.status ?? 1);
