import fs from "node:fs";
import path from "node:path";
import { READ_ONLY_PROPERTIES } from "./engine-apis.ts";

const namesOf = (classes: string[]) => classes.flatMap((name) => READ_ONLY_PROPERTIES[name]?.split(" ") ?? []);
const NAMES = new Set(namesOf(Object.keys(READ_ONLY_PROPERTIES)));
/** What scripts set properties on. Other classes have names such as `Data` and `Status`, which any table has. */
const OFTEN_SET =
	"BasePart MeshPart SurfaceAppearance MaterialVariant Attachment Seat VehicleSeat Humanoid Player Players Camera Sound GuiBase2d ScrollingFrame TextLabel TextButton TextBox UIGridStyleLayout Object";
const SUSPECTS = new Set(namesOf(OFTEN_SET.split(" ")).filter((name) => name !== "RootPart"));

/** Whether a file may set a property that can only be read, so that it is worth half a second of the other solver. */
export const setsReadOnly = (source: string) =>
	[...source.matchAll(/\.(\w+)\s*(?:\+|-|\*|\/{1,2}|%|\^|\.\.)?=(?!=)/g)].some(([, name = ""]) => SUSPECTS.has(name));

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
