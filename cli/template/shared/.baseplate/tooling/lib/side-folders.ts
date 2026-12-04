// Where code runs is the folder it sits in: in Rojo's layout, src/server, src/client or src/shared.
export const SIDES = ["server", "client", "shared"];

const SIDE_ROOT = /\/(server|client|shared)$/;

/** The longest of `roots` that holds `file`. */
export function rootOf(file: string, roots: string[]): string | undefined {
	return roots.filter((root) => file.startsWith(`${root}/`)).sort((a, b) => b.length - a.length)[0];
}

/** The side a side folder is. */
export const sideOfRoot = (root: string): string | undefined => SIDE_ROOT.exec(root)?.[1];

/**
 * In Rojo's layout, a source outside the side folders, which nothing mounts, and a side folder inside
 * another, which runs where its outer one does.
 */
export function sideFolderErrors(files: string[], sourceRoots: string[], sideRoots: string[]): string[] {
	const errors: string[] = [];
	const reported = new Set<string>();
	for (const file of files) {
		const root = rootOf(file, sideRoots);
		if (root === undefined) {
			errors.push(
				`${file}: ${sourceRoots.join(", ")} holds three folders, server/, client/ and shared/, and nothing else: code goes in the one that runs it.`,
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
