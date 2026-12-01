// The ESLint rules that keep one side's Roblox APIs (side-apis.ts) out of the other side's folder:
// the compiler can't tell, so `Players.LocalPlayer` in server/ type-checks and is nil at runtime, and
// `DataStoreService` in client/ throws or is a design error. eslint.config.ts adds `sideRestrictions`.
// A file's side is its mount's, from the project file, so a hand-written project's folders are as
// safe as the starter's. Where Rogen writes the project file, its folder names count too, for a folder
// the project file doesn't map until the next `mise run generate`.
import type { Generator, Mount, Side, Stack } from "../hooks/game.ts";
import { stackRuleOn } from "./rules.ts";
import {
	CLIENT_ONLY_MEMBERS,
	CLIENT_ONLY_SERVICES,
	NEXT,
	SERVER_ONLY_HTTP,
	SERVER_ONLY_MEMBERS,
	SERVER_ONLY_SERVICES,
	WHERE,
	type Works,
} from "./side-apis.ts";

export const SAVE_BY_HAND =
	"Player data goes through a data library (ProfileStore or Lapis), not DataStoreService by hand. For another store, such as a leaderboard's, disable this rule on the line and say why.";

function messageFor(name: string, works: Works, side: Side): string {
	const base = `${name} ${WHERE[works]}`;
	if (side === "shared") {
		return `${base}, and shared/ runs on both sides: ${NEXT[works]}. If the call is guarded by RunService.IsServer()/IsClient(), disable this rule on that line with a comment saying so.`;
	}
	return `${base}: ${NEXT[works]}.`;
}

const error = (...options: unknown[]): ["error", ...unknown[]] => ["error", ...options];

export function sideRules(side: Side, engineSpec = false, saveByHand = true) {
	const avoid: Works[] = side === "server" ? ["client"] : side === "client" ? ["server"] : ["client", "server"];
	const services = (works: Works) => (works === "client" ? CLIENT_ONLY_SERVICES : SERVER_ONLY_SERVICES);
	const members = (works: Works) => (works === "client" ? CLIENT_ONLY_MEMBERS : SERVER_ONLY_MEMBERS);

	const names = avoid.flatMap((works) =>
		services(works).map((name) => ({ name, message: messageFor(name, works, side) })),
	);
	if (side === "server" && !engineSpec && saveByHand) names.push({ name: "DataStoreService", message: SAVE_BY_HAND });
	return {
		"@typescript-eslint/no-restricted-imports": error({
			paths: names.map(({ name, message }) => ({
				name: "@rbxts/services",
				importNames: [name],
				allowTypeImports: true,
				message,
			})),
		}),
		"no-restricted-properties": error(
			...avoid.flatMap((works) => [
				...members(works).map((property) => ({ property, message: messageFor(property, works, side) })),
				...(works === "server"
					? SERVER_ONLY_HTTP.map((property) => ({
							object: "HttpService",
							property,
							message: messageFor(`HttpService.${property}`, works, side),
						}))
					: []),
			]),
		),
		"no-restricted-syntax": error(
			...names.map(({ name, message }) => ({
				selector: `CallExpression[callee.property.name="GetService"][arguments.0.value="${name}"]`,
				message,
			})),
		),
	};
}

/** What the side rules need of the game: the model's mounts and roots, who writes its project file, and its stack. */
export interface SideGame {
	mounts: Mount[];
	roots: string[];
	generator: Generator;
	starter: boolean;
	stack: Stack[];
}

/** The folders of one side the project file mounts, shallowest first, so a folder inside another of a different side wins. */
const foldersOf = (mounts: Mount[], side: Side) =>
	[...new Set(mounts.filter((mount) => mount.side === side).map((mount) => mount.path))].sort(
		(a, b) => a.length - b.length,
	);

export function sideRestrictions(game: SideGame) {
	const saveByHand = stackRuleOn("dataStore", game);
	const rogen = game.generator === "rogen";
	const named = (side: Side) =>
		game.roots.flatMap((root) => [
			`${root}/app/${side}/**/*.{ts,tsx}`,
			`${root}/{features,game,platform}/*/${side}/**/*.{ts,tsx}`,
		]);
	const sides = rogen
		? (["server", "client", "shared"] as const).map((side) => ({
				files: named(side),
				rules: sideRules(side, false, saveByHand),
			}))
		: [];
	const mounted = [...new Map(game.mounts.map((mount) => [`${mount.path}|${mount.side}`, mount])).values()]
		.sort((a, b) => a.path.length - b.path.length)
		.map((mount) => ({
			files: [`${mount.path}/**/*.{ts,tsx}`, mount.path],
			rules: sideRules(mount.side, false, saveByHand),
		}));
	// A script's suffix decides its side, wherever it is mounted.
	const scripts =
		game.mounts.length === 0
			? []
			: (["server", "client"] as const).map((side) => ({
					files: [...new Set(game.mounts.map((mount) => `${mount.path}/**/*.${side}.{ts,tsx}`))],
					rules: sideRules(side, false, saveByHand),
				}));
	// Engine specs in server folders, which come after and so win.
	const engineSpecs = {
		files: [
			...(rogen
				? game.roots.flatMap((root) => [
						`${root}/app/server/**/*.engine.spec.ts`,
						`${root}/{features,game,platform}/*/server/**/*.engine.spec.ts`,
					])
				: []),
			...foldersOf(game.mounts, "server").map((folder) => `${folder}/**/*.engine.spec.ts`),
		],
		rules: sideRules("server", true, saveByHand),
	};
	return [...sides, ...mounted, ...scripts, engineSpecs];
}

const ZONES: { target: Side; from: Side[]; message: string }[] = [
	{
		target: "shared",
		from: ["server", "client"],
		message: "Shared code ships to both sides, so it can't import server or client code.",
	},
	{
		target: "client",
		from: ["server"],
		message: "Client code can't import server code: it never reaches the client.",
	},
	{ target: "server", from: ["client"], message: "Server code can't import client code." },
];

/**
 * Globs for the files under `base`, leaving out the folders inside it that `below` lists (their paths
 * from `base`, as segments): each level takes its own files, every folder but the excluded ones, and
 * goes on into the folders that hold a deeper exclusion.
 */
function globsAround(base: string, below: string[][]): string[] {
	if (below.length === 0) return [`${base}/**`];
	if (below.some((segments) => segments.length === 0)) return [];
	const heads = new Map<string, string[][]>();
	for (const [head = "", ...rest] of below) heads.set(head, [...(heads.get(head) ?? []), rest]);
	return [
		`${base}/*`,
		`${base}/!(${[...heads.keys()].join("|")})/**`,
		...[...heads].flatMap(([name, rest]) => globsAround(`${base}/${name}`, rest)),
	];
}

/** The files of a mounted folder, without the folders inside it that are mounted with another side. */
const ownFiles = (mounts: Mount[], side: Side, folder: string) =>
	globsAround(
		`./${folder}`,
		mounts
			.filter((mount) => mount.side !== side && mount.path.startsWith(`${folder}/`))
			.map((mount) => mount.path.slice(folder.length + 1).split("/")),
	);

/** The imports a side may not make, for `import-x/no-restricted-paths`: from the mounted folders, and from Rogen's folder names. */
export function sideZones(game: Pick<SideGame, "mounts" | "generator">) {
	const folders = (side: Side) => foldersOf(game.mounts, side);
	return ZONES.flatMap(({ target, from, message }) => {
		const byName =
			game.generator === "rogen"
				? [{ target: `./**/${target}/**`, from: from.map((side) => `./**/${side}/**`), message }]
				: [];
		const forbidden = from.flatMap((side) => folders(side).flatMap((folder) => ownFiles(game.mounts, side, folder)));
		const byMount =
			forbidden.length === 0
				? []
				: folders(target).flatMap((folder) => {
						const own = ownFiles(game.mounts, target, folder);
						const [only] = own;
						return own.length === 0
							? []
							: [{ target: own.length === 1 && only !== undefined ? only : own, from: forbidden, message }];
					});
		return [...byName, ...byMount];
	});
}
