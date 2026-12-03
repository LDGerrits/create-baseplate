import { fetchProblem, pinnedVersion, runCreateBaseplate } from "./pinned-cli.ts";

const pin = pinnedVersion();
if (pin === undefined) {
	console.error("✗ .baseplate/project.json pins no create-baseplate version.");
	process.exit(1);
}
const run = runCreateBaseplate(pin, ["add", ...process.argv.slice(2)]);
if (run.error !== undefined) {
	console.error(`✗ Couldn't run create-baseplate@${pin}: ${run.error.message}`);
	process.exit(1);
}
const problem = run.status === 0 ? undefined : fetchProblem(pin);
if (problem !== undefined) console.error(`✗ ${problem}`);
process.exit(run.status ?? 1);
