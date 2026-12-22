import path from "node:path";

export const SIDES = ["server", "client", "shared"];

const SIDE_ROOT = /\/(server|client|shared)$/;

export function rootOf(file: string, roots: string[]): string | undefined {
	return roots.filter((root) => file.startsWith(`${root}/`)).sort((a, b) => b.length - a.length)[0];
}

export const sideOfRoot = (root: string): string | undefined => SIDE_ROOT.exec(root)?.[1];

/**
 * Whether the project file mounts side folders inside other folders (`src/shop/server`), as a generator
 * such as Rogen writes it for a game that keeps each feature in one folder.
 */
export const mountsByFeature = (mountPaths: string[], sideRoots: string[]): boolean =>
	mountPaths.some((mounted) => rootOf(`${mounted}/`, sideRoots) === undefined && outermostSide(mounted) !== undefined);

function outermostSide(file: string): string | undefined {
	const parts = file.split("/");
	const side = parts.findIndex((part) => SIDES.includes(part));
	return side === -1 ? undefined : parts.slice(0, side + 1).join("/");
}

/**
 * A source outside the side folders, which nothing mounts, and a side folder inside another, which runs
 * where its outer one does. With `byFeature`, a side folder may be at any depth.
 */
export function sideFolderErrors(
	files: string[],
	sourceRoots: string[],
	sideRoots: string[],
	byFeature = false,
): string[] {
	const errors: string[] = [];
	const reported = new Set<string>();
	for (const file of files) {
		const root = byFeature ? outermostSide(path.posix.dirname(file)) : rootOf(file, sideRoots);
		if (root === undefined) {
			errors.push(
				byFeature
					? `${file}: it's in no server/, client/ or shared/ folder, so nothing says where it runs: put it in one, inside its feature's folder.`
					: `${file}: ${sourceRoots.join(", ")} holds three folders, server/, client/ and shared/, and nothing else: code goes in the one that runs it.`,
			);
			continue;
		}
		const inner = file
			.slice(root.length + 1)
			.split("/")
			.slice(0, -1)
			.find((part) => SIDES.includes(part));
		if (inner === undefined || reported.has(`${root}/${inner}`)) continue;
		reported.add(`${root}/${inner}`);
		errors.push(
			`${file}: ${root}/ is already the ${sideOfRoot(root)} side, so a ${inner}/ folder inside it runs there too: code that runs on ${inner} goes in ${root.replace(SIDE_ROOT, "")}/${inner}/.`,
		);
	}
	return errors;
}

/** A script beside a module that gets the same name in the game, where `script.Parent.Shop` then finds either. */
export function namesakeErrors(files: string[]): string[] {
	const byName = new Map(files.map((file) => [file.replace(/\.\w+$/, ""), file]));
	return files.flatMap((file) => {
		const name = file.replace(/\.\w+$/, "");
		const module = byName.get(name.replace(/\.(server|client)$/, ""));
		if (module === undefined || module === file) return [];
		const instance = path.posix.basename(module).replace(/\.\w+$/, "");
		return [
			`${file}: it and ${path.posix.basename(module)} are both named ${instance} in the game, so script.Parent.${instance} can be either one: rename one of them.`,
		];
	});
}
