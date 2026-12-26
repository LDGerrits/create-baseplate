import fs from "node:fs";
import path from "node:path";
import { READ_ONLY_PROPERTIES } from "./engine-apis.ts";

const NAMES = new Set(Object.values(READ_ONLY_PROPERTIES).flatMap((names) => names.split(" ")));
/** Set all the time, and read-only only on classes that a script hardly meets: not worth a second look. */
const EVERYDAY = new Set("Active Animation C0 C1 Enabled Name Part0 Part1 Position Size Speed Text Visible".split(" "));

/** Whether a file sets a field with the name of a property that some class doesn't let a script set. */
export const setsReadOnly = (source: string) =>
	[...source.matchAll(/\.(\w+)\s*(?:\+|-|\*|\/{1,2}|%|\^|\.\.)?=(?!=)/g)].some(
		([, name = ""]) => NAMES.has(name) && !EVERYDAY.has(name),
	);

/** luau-lsp says the same of a property that doesn't exist, which the other solver reports better. */
export const isReadOnlyError = (line: string) =>
	NAMES.has(/: TypeError: Property (\w+) of type '\w+' is read-only$/.exec(line)?.[1] ?? "");

/** The Luau files among files and folders. */
export const luauFilesIn = (sources: string[]): string[] =>
	sources.flatMap((source) =>
		fs.statSync(source).isDirectory()
			? fs
					.readdirSync(source, { recursive: true, encoding: "utf8" })
					.filter((file) => /\.luau?$/.test(file))
					.map((file) => path.join(source, file))
			: [source],
	);
