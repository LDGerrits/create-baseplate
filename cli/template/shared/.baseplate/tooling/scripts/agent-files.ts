import fs from "node:fs";
import { readRecord } from "../lib/game.ts";
import { clashAdvice } from "../lib/updates.ts";
import { fetchProblem, runCreateBaseplate } from "./pinned-cli.ts";

const BASE = ".baseplate/agent-files.json";
const check = process.argv.includes("--check");

if (!fs.existsSync(BASE)) process.exit(0);
const baseplate = readRecord() as { version?: string; adopted?: unknown } | undefined;
const pin = baseplate?.version;
const adopted = baseplate?.adopted !== undefined;
const recorded = () => JSON.parse(fs.readFileSync(BASE, "utf8")) as { version: string; files: Record<string, string> };
const { version } = recorded();
const findClashes = () => Object.entries(recorded().files).filter(([file]) => fs.existsSync(`${file}.baseplate-new`));
let clashes = findClashes();

let failed = false;
if (pin !== undefined && pin !== version) {
	if (check || process.env.CI) {
		console.log(
			`✗ .baseplate/project.json pins create-baseplate ${pin}, but the agent files are ${version}'s: run \`mise run install\`.`,
		);
		failed = true;
	} else {
		console.log(`Updating the agent files from create-baseplate ${version} to ${pin}`);
		const sync = runCreateBaseplate(pin, ["upgrade", "--files-only"]);
		clashes = findClashes();
		if (sync.error !== undefined || (sync.status !== 0 && clashes.length === 0)) {
			const problem = sync.error ? `Couldn't run create-baseplate@${pin}: ${sync.error.message}` : fetchProblem(pin);
			if (problem !== undefined) console.log(`✗ ${problem}`);
			failed = true;
		}
	}
}
for (const [file, text] of clashes) {
	const whole = fs.readFileSync(`${file}.baseplate-new`, "utf8").replaceAll("\r\n", "\n") === text;
	const advice = clashAdvice(file, whole);
	// A project may keep the file it had before Baseplate as it is.
	const settled = adopted && whole;
	console.log(settled ? advice : `✗ ${advice}`);
	if (check && !settled) failed = true;
}
process.exit(failed ? 1 : 0);
