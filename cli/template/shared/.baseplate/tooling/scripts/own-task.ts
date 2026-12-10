// Runs the game's own task of this name, from its mise.toml, when it has one: how a game adds a step
// (such as writing its project file with a generator) to one of Baseplate's tasks without replacing it.
import spawn from "cross-spawn";

const [name] = process.argv.slice(2);
if (name === undefined) throw new Error("own-task: name the task");
const info = spawn.sync("mise", ["tasks", "info", name, "--json"], { encoding: "utf8" });
if (info.status === 0) {
	const run = spawn.sync("mise", ["run", "--quiet", name], { stdio: "inherit" });
	process.exit(run.status ?? 1);
}
