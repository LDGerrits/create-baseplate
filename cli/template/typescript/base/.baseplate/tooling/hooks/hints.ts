const HINTS = (mountedIn: string, stale: string | undefined): [RegExp, string][] => [
	...(stale === undefined
		? []
		: [[/: import doesn't resolve: |waits for modules that never come/, stale] as [RegExp, string]]),
	[
		/non-method where method was expected|expectedMethodGotFunction/,
		"roblox-ts compiles a method and a function property differently: to stub an interface's method, write a method (`{ getBalance() { return 0; } }`), not an arrow function in a property.",
	],
	[
		/Property '\w+' does not exist on type '(Model|Instance|Player|PlayerGui|Folder|Workspace)'/,
		"only instances in the project and world/ are typed. Reach what appears at runtime (a character's Humanoid, a mounted ScreenGui) with WaitForChild or FindFirstChildOfClass and check its class; for a Roblox API member, search node_modules/@rbxts/types/include/generated/None.d.ts.",
	],
	[
		/TS2550: Property '\w+' does not exist/,
		"strings, arrays, maps and sets have roblox-ts's methods, not all of JavaScript's: see node_modules/@rbxts/compiler-types/types/.",
	],
	[
		/TS2441: Duplicate identifier 'Object'/,
		'the name Object is reserved: import ObjectUtils from "@rbxts/object-utils".',
	],
	[
		/no-invalid-identifier|noReservedIdentifier/,
		"Luau and roblox-ts keep that name for themselves. Rename it after what it holds: `next` to `nextRound`, `string` to `text`, `end` to `finish`, `error` to `problem`. A property may have any name.",
	],
	[
		/Cannot find module '(src|server|client|shared|out)\//,
		"import the game's own code by its path from the file: `../../shared/<area>/<file>`. Client code can't import server code: it asks for it through a remote.",
	],
	[
		/Cannot find module '(?!\.|(?:src|server|client|shared|out)\/)[^']*'/,
		`packages come from the @rbxts scope (pnpm add @rbxts/<name>); a plain npm package doesn't run in Roblox. A package from a new scope also needs a mount under ReplicatedStorage.rbxts_include.node_modules in ${mountedIn}.`,
	],
];

/** `stale` is what to do about a module the built place misses. */
export function hintsFor(output: string, mountedIn = "default.project.json", stale?: string): string[] {
	return HINTS(mountedIn, stale)
		.filter(([pattern]) => pattern.test(output))
		.map(([, hint]) => `Hint: ${hint}`);
}

const UNTYPED = /error typed|type error|be resolved|of type `any`|any value in/;

/**
 * A failed step's output without the task's own lines, and lint's without the unsafe values ESLint finds
 * wherever a type is missing, which go once the code compiles.
 */
export function ownProblems(step: string, output: string, failed: string[]): string {
	if (step === "compile") {
		const errors = output.replace(/^( *sloptor v.*| *Failed .* {2}· .*|\[compile\] ERROR task failed)$/gm, "").trim();
		return errors === "" ? output : errors;
	}
	if (step !== "lint" || !failed.includes("compile")) return output;
	const lines = output.split("\n");
	const own = lines.filter((line) => !UNTYPED.test(line));
	if (own.length === lines.length) return output;
	const kept = own.filter((line) => line !== "" && !line.startsWith("✖ "));
	return [...kept, `${lines.length - own.length} more where a type is missing: fix what compile reports first.`].join(
		"\n",
	);
}
