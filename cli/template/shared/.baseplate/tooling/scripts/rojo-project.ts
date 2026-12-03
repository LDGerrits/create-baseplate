import fs from "node:fs";
import path from "node:path";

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

/** What `mergeTrees` calls its two sides in errors, and how it lists a folder's entries. */
interface MergeOptions {
	base?: string;
	over?: string;
	/** The names a `$path` folder holds as instances: each file's name without its extensions. */
	entries?: (folder: string) => string[];
}

export const folderEntries = (folder: string): string[] => {
	try {
		return fs.readdirSync(folder).map((name) => name.split(".")[0] ?? name);
	} catch {
		return [];
	}
};

/**
 * One tree laid over another, node by node (the world over the code, or the shared world over a
 * place's): a node gets children from both as long as they never claim the same name, so
 * ReplicatedStorage can hold the code's Packages and the world's Assets. Throws an error naming
 * the node when both set the same key, when `over` adds children to a node `base` maps to a folder
 * (Rojo takes a folder's contents from the disk), when a child of `base` is also in the folder
 * `over` maps the node to, or when a node is a different class in each.
 */
export function mergeTrees(
	base: ProjectNode,
	over: ProjectNode,
	at: string,
	{ base: baseName = "the code's", over: overName = "world/", entries = folderEntries }: MergeOptions = {},
): ProjectNode {
	const merged: ProjectNode = { ...base };
	const children = Object.keys(over).filter((key) => !key.startsWith("$"));
	if ("$path" in base && children.length > 0) {
		throw new Error(
			`${at} is a folder of ${baseName}, so ${overName} can't add ${children.join(", ")} to it; map them under another node`,
		);
	}
	if ("$path" in over) {
		const folder = pathOf(over.$path);
		const held = entries(folder);
		for (const key of Object.keys(base).filter((name) => !name.startsWith("$") && held.includes(name))) {
			throw new Error(`${at}.${key} is in ${baseName} and in ${folder}, which ${overName} maps ${at} to; rename one`);
		}
	}
	for (const [key, node] of Object.entries(over)) {
		if (!(key in merged)) {
			merged[key] = node;
		} else if (key.startsWith("$")) {
			if (key === "$className" && merged[key] === node) continue;
			throw new Error(`${at} has ${key} in both ${baseName} and ${overName}; set it in one`);
		} else {
			merged[key] = mergeTrees(merged[key] as ProjectNode, node as ProjectNode, `${at}.${key}`, {
				base: baseName,
				over: overName,
				entries,
			});
		}
	}
	return merged;
}

/** `over`'s services laid over `base`'s tree, each one that both have merged by `mergeTrees`. */
export function mergeServices(base: ProjectNode, over: ProjectNode, options: MergeOptions = {}): ProjectNode {
	const tree: ProjectNode = { ...base };
	for (const [service, node] of Object.entries(over)) {
		if (service.startsWith("$")) continue;
		tree[service] =
			service in tree ? mergeTrees(tree[service] as ProjectNode, node as ProjectNode, service, options) : node;
	}
	return tree;
}

/** The shared world's project file in a multi-place game: projects/common/world/default.project.json. */
export const sharedWorldProject = (placeDir: string) =>
	path.join(placeDir, "..", "common", "world", "default.project.json");

/**
 * The folders a place's world is in: its own, and the shared world's in a multi-place game. The
 * check on whether the world changed (world-session.ts) hashes all of them.
 */
export const worldDirs = (placeDir = process.cwd()): string[] => {
	const shared = sharedWorldProject(placeDir);
	return [path.join(placeDir, "world"), ...(fs.existsSync(shared) ? [path.dirname(shared)] : [])];
};

/**
 * A place's world project and the shared world's (if it has one) as one project, with paths from
 * the place's folder: what forge builds Studio's place from and syncs back to, so an edit lands in the folder
 * of the node that holds it, the shared world's or the place's. They merge as the world and the
 * code do (`mergeTrees`, the place as the base): a node takes children from both when they never
 * claim the same key, so a place can add `Assets.Lobby` to the shared `Assets` folder. Syncback
 * rules add up.
 */
export function combineWorlds(
	shared: ProjectNode | undefined,
	place: ProjectNode,
	sharedFrom: string,
	options: Pick<MergeOptions, "entries"> = {},
): ProjectNode {
	const sharedTree = mapPaths((shared?.tree ?? {}) as ProjectNode, (p) => path.posix.join(sharedFrom, p));
	const tree = mergeServices(
		mapPaths(place.tree as ProjectNode, (p) => path.posix.join("world", p)),
		sharedTree,
		{
			base: "the place's world",
			over: "the shared world",
			...options,
		},
	);
	return { name: "world", syncbackRules: addRules(place.syncbackRules, shared?.syncbackRules), tree };
}

type Rules = Record<string, unknown>;

function addRules(a: unknown, b: unknown): Rules | undefined {
	if (a === undefined || b === undefined) return (a ?? b) as Rules | undefined;
	const merged: Rules = { ...(a as Rules) };
	for (const [key, value] of Object.entries(b as Rules)) {
		const had = merged[key];
		if (had === undefined) merged[key] = value;
		else if (Array.isArray(had) && Array.isArray(value)) merged[key] = [...new Set([...had, ...value])];
		else merged[key] = addRules(had, value);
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
