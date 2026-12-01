import { spawnSync } from "node:child_process";
import { readRecord } from "../hooks/game.ts";

// Runs the create-baseplate this game pins, which renders the game as that version's template makes it.
const pin = (readRecord() as { version?: string } | undefined)?.version;
if (pin === undefined) {
	console.error("✗ .baseplate/project.json pins no create-baseplate version.");
	process.exit(1);
}
const run = spawnSync("pnpm", ["dlx", `create-baseplate@${pin}`, "add", ...process.argv.slice(2)], {
	stdio: "inherit",
	shell: process.platform === "win32",
});
if (run.error !== undefined) {
	console.error(`✗ Couldn't run create-baseplate@${pin}: ${run.error.message}`);
	process.exit(1);
}
process.exit(run.status ?? 1);
