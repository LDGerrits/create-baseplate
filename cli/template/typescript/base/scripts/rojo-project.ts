import fs from "node:fs";

export type ProjectNode = Record<string, unknown>;

export const writeIfChanged = (file: string, text: string) => {
	if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) fs.writeFileSync(file, text);
};

const pathOf = (value: unknown) => (typeof value === "string" ? value : (value as { optional: string }).optional);

/** Every `$path` in a project tree, in tree order. */
export function pathsIn(node: unknown): string[] {
	if (Array.isArray(node) || node === null || typeof node !== "object") return [];
	return Object.entries(node).flatMap(([key, value]) => (key === "$path" ? [pathOf(value)] : pathsIn(value)));
}

/** The project with each path in it, `$path` and `globIgnorePaths`, moved by `move`. */
export function mapPaths<T>(node: T, move: (path: string) => string): T {
	if (Array.isArray(node) || node === null || typeof node !== "object") return node;
	return Object.fromEntries(
		Object.entries(node).map(([key, value]) => {
			if (key === "globIgnorePaths" && Array.isArray(value)) return [key, value.map((glob: string) => move(glob))];
			if (key !== "$path") return [key, mapPaths(value, move)];
			return [key, typeof value === "string" ? move(value) : { ...value, optional: move(pathOf(value)) }];
		}),
	) as T;
}

/**
 * The world's tree laid over the code's, node by node: a node gets children from both as long as
 * they never claim the same name, so ReplicatedStorage can hold the code's Packages and the
 * world's Assets. Throws an error naming the node when both set the same key, when the world adds
 * children to a node the code maps to a folder (Rojo takes a folder's contents from the disk), or
 * when a node is a different class in each.
 */
export function mergeTrees(code: ProjectNode, world: ProjectNode, at: string): ProjectNode {
	const merged: ProjectNode = { ...code };
	const children = Object.keys(world).filter((key) => !key.startsWith("$"));
	if ("$path" in code && children.length > 0) {
		throw new Error(
			`${at} is a folder of the code's, so world/ can't add ${children.join(", ")} to it; map them under another node`,
		);
	}
	for (const [key, node] of Object.entries(world)) {
		if (!(key in merged)) {
			merged[key] = node;
		} else if (key.startsWith("$")) {
			if (key === "$className" && merged[key] === node) continue;
			throw new Error(`${at} has ${key} in both the code's project file and world/; set it in one`);
		} else {
			merged[key] = mergeTrees(merged[key] as ProjectNode, node as ProjectNode, `${at}.${key}`);
		}
	}
	return merged;
}

/** The game with loadstring() on, which Jest needs and a live game shouldn't have. */
export function testProjectOf(game: ProjectNode): ProjectNode {
	const tree = game.tree as ProjectNode;
	const serverScripts = (tree.ServerScriptService ?? { $className: "ServerScriptService" }) as ProjectNode;
	return {
		...game,
		name: "test",
		tree: {
			...tree,
			ServerScriptService: {
				...serverScripts,
				$properties: { ...(serverScripts.$properties as ProjectNode | undefined), LoadStringEnabled: true },
			},
		},
	};
}
