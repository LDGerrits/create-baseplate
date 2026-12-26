import { deprecatedClasses } from "./deprecated-classes.ts";
import type { Mount, Side, Stack } from "./game.ts";
import { dataLibraryOf, stackRuleOn } from "./rules.ts";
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

const saveByHand = (library: string) =>
	`Player data goes through ${library}, not DataStoreService by hand. For another store, such as a leaderboard's, disable this rule on the line and say why.`;

function messageFor(name: string, works: Works, side: Side): string {
	const base = `${name} ${WHERE[works]}`;
	if (side === "shared") {
		return `${base}, and shared/ runs on both sides: ${NEXT[works]}. If the call is guarded by RunService.IsServer()/IsClient(), disable this rule on that line with a comment saying so.`;
	}
	return `${base}: ${NEXT[works]}.`;
}

const DEPRECATED = [...deprecatedClasses("disable this rule on the line and say why")].map(([name, message]) => ({
	selector: `NewExpression[callee.name="Instance"][arguments.0.value="${name}"]`,
	message,
}));

const error = (...options: unknown[]): ["error", ...unknown[]] => ["error", ...options];

/** `dataLibrary` names what player data goes through, where the game is asked to use one. */
function sideRules(side: Side, engineSpec = false, dataLibrary?: string) {
	const avoid: Works[] = side === "server" ? ["client"] : side === "client" ? ["server"] : ["client", "server"];
	const services = (works: Works) => (works === "client" ? CLIENT_ONLY_SERVICES : SERVER_ONLY_SERVICES);
	const members = (works: Works) => (works === "client" ? CLIENT_ONLY_MEMBERS : SERVER_ONLY_MEMBERS);

	const names = avoid.flatMap((works) =>
		services(works).map((name) => ({ name, message: messageFor(name, works, side) })),
	);
	if (side === "server" && !engineSpec && dataLibrary !== undefined)
		names.push({ name: "DataStoreService", message: saveByHand(dataLibrary) });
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
			...DEPRECATED,
		),
	};
}

export interface SideGame {
	mounts: Mount[];
	roots: string[];
	starter: boolean;
	stack: Stack[];
}

const foldersOf = (mounts: Mount[], side: Side) =>
	[...new Set(mounts.filter((mount) => mount.side === side).map((mount) => mount.path))].sort(
		(a, b) => a.length - b.length,
	);

export function sideRestrictions(game: SideGame) {
	const dataLibrary = stackRuleOn("dataStore", game) ? dataLibraryOf(game.stack) : undefined;
	const mounted = [...new Map(game.mounts.map((mount) => [`${mount.path}|${mount.side}`, mount])).values()]
		.sort((a, b) => a.path.length - b.path.length)
		.map((mount) => ({
			files: [`${mount.path}/**/*.{ts,tsx}`, mount.path],
			rules: sideRules(mount.side, false, dataLibrary),
		}));
	const scripts =
		game.mounts.length === 0
			? []
			: (["server", "client"] as const).map((side) => ({
					files: [...new Set(game.mounts.map((mount) => `${mount.path}/**/*.${side}.{ts,tsx}`))],
					rules: sideRules(side, false, dataLibrary),
				}));
	const engineSpecs = {
		files: foldersOf(game.mounts, "server").map((folder) => `${folder}/**/*.engine.spec.ts`),
		rules: sideRules("server", true, dataLibrary),
	};
	return [...mounted, ...scripts, engineSpecs];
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

const ownFiles = (mounts: Mount[], side: Side, folder: string) =>
	globsAround(
		`./${folder}`,
		mounts
			.filter((mount) => mount.side !== side && mount.path.startsWith(`${folder}/`))
			.map((mount) => mount.path.slice(folder.length + 1).split("/")),
	);

/** The folders themselves, unless a glob leaves part of one out: the rule compiles its globs again for each file. */
function asFolders(globs: string[]): string[] {
	const folders = globs.map((glob) => glob.replace(/\/\*\*$/, ""));
	return folders.some((folder) => /[*?!()[\]{}]/.test(folder)) ? globs : folders;
}

export function sideZones(game: Pick<SideGame, "mounts">) {
	const folders = (side: Side) => foldersOf(game.mounts, side);
	return ZONES.flatMap(({ target, from, message }) => {
		const forbidden = asFolders(
			from.flatMap((side) => folders(side).flatMap((folder) => ownFiles(game.mounts, side, folder))),
		);
		const byMount =
			forbidden.length === 0
				? []
				: folders(target).flatMap((folder) => {
						const own = asFolders(ownFiles(game.mounts, target, folder));
						const [only] = own;
						return own.length === 0
							? []
							: [{ target: own.length === 1 && only !== undefined ? only : own, from: forbidden, message }];
					});
		return byMount;
	});
}
