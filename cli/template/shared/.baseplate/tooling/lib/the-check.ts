import spawn from "cross-spawn";

const OURS = /[\\/]\.baseplate[\\/]tooling[\\/]tasks\.toml$/;

/** Whether the game's mise.toml, or another file of its own, defines the task in place of Baseplate's. */
export function ownsTask(name: string, cwd: string = process.cwd()): boolean {
	const info = spawn.sync("mise", ["tasks", "info", name, "--json"], { cwd, encoding: "utf8" });
	if (info.status !== 0) return false;
	try {
		const { source } = JSON.parse(info.stdout) as { source?: unknown };
		return typeof source === "string" && !OURS.test(source);
	} catch {
		return false;
	}
}

/**
 * What the hooks run for the check. Baseplate's check is run by its script, since a task of the same
 * name in the game's mise.toml would replace it; the game's task then runs too, so it can only add.
 */
export function checkCommands(task: "check" | "ci", owned: boolean = ownsTask(task)): string[][] {
	const ours = [
		"mise",
		"exec",
		"--",
		"node",
		".baseplate/tooling/scripts/check.ts",
		...(task === "ci" ? ["--ci"] : []),
	];
	return owned ? [ours, ["mise", "run", "--quiet", task]] : [ours];
}
