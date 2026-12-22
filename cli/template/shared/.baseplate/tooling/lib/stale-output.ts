// A TypeScript game's compiled output can miss a module whose source is there: Sloptor 3.0.3 drops the
// output of a source that was gone for a moment, and later compiles pass without it (howmanyslop/sloptor#290).
import path from "node:path";
import { type GameModel, mountOfFile, tsOption } from "./game.ts";
import { mounted } from "./trace.ts";

const WAITS = /Infinite yield possible on '(.+):WaitForChild\("([^"]+)"\)'/;

/** The source file, or the first of the folder's, whose module the game waits for in vain, from what the engine says. */
export function missingModule(message: string, model: Pick<GameModel, "mounts" | "files">): string | undefined {
	const [, parent, child] = WAITS.exec(message) ?? [];
	if (parent === undefined || child === undefined) return undefined;
	const instance = mounted(`${parent}.${child}`);
	const at = (file: string) => mountOfFile(model.mounts, file)?.instance.join(".");
	return (
		model.files.find((file) => at(file) === instance) ??
		model.files.find((file) => at(file)?.startsWith(`${instance}.`))
	);
}

/** What brings a missing module back. */
export function staleOutput(model: Pick<GameModel, "root" | "places">): string {
	const records = model.places.map(({ name, dir }) => {
		const outDir = tsOption(model.root, dir === "." ? "tsconfig.json" : `tsconfig.${name}.json`, "outDir", "out");
		return path.posix.join(outDir, "*.tsbuildinfo");
	});
	return `the source of a missing module is fine, so don't change it: the compiled output is stale, and compiling again doesn't add the module. Delete the compiler's record of what it wrote (\`rm ${[...new Set(records)].join(" ")}\`) and run \`mise run check\`, which then compiles every file.`;
}
