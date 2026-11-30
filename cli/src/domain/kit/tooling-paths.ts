import type { Files } from "../agent-files/agent-files.ts";

const GROUP_FILE = /^\.baseplate\/tooling\/packages\/([^/]+)\/package\.json$/;

/** The groups of packages (`.baseplate/tooling/packages/<group>`) among the tooling's files. */
export const groupsOf = (files: Files): string[] =>
	Object.keys(files).flatMap((file) => GROUP_FILE.exec(file)?.[1] ?? []);

/** The folder of a group's binaries, as mise.toml's `_.path` names it. */
export const groupBin = (group: string) => `{{config_root}}/.baseplate/tooling/packages/${group}/node_modules/.bin`;

/**
 * mise.toml with the binaries of each group on its `_.path`, where they aren't yet. Undefined when
 * there is nothing to add, or the `_.path` is one this can't edit (it has a comment, or there is none).
 */
export function withGroupPaths(mise: string, groups: string[]): string | undefined {
	const list = /^(_\.path\s*=\s*)\[([^\]]*)\]/m.exec(mise);
	if (list?.[1] === undefined || list[2] === undefined || list[2].includes("#")) return undefined;
	const entries = [...list[2].matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? "");
	const missing = groups.map(groupBin).filter((bin) => !entries.includes(bin));
	if (missing.length === 0) return undefined;
	const all = [...entries, ...missing];
	return mise.replace(list[0], `${list[1]}[\n${all.map((entry) => `\t"${entry}",\n`).join("")}]`);
}
