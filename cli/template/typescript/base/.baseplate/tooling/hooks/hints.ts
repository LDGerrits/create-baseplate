const HINTS = (mountedIn: string): [RegExp, string][] => [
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
		/Cannot find module '(src|server|client|shared|out)\//,
		"import the game's own code by its path from the file: `../../shared/<area>/<file>`. Client code can't import server code: it asks for it through a remote.",
	],
	[
		/Cannot find module '(?!\.|(?:src|server|client|shared|out)\/)[^']*'/,
		`packages come from the @rbxts scope (pnpm add @rbxts/<name>); a plain npm package doesn't run in Roblox. A package from a new scope also needs a mount under ReplicatedStorage.rbxts_include.node_modules in ${mountedIn}.`,
	],
];

export function hintsFor(output: string, mountedIn = "default.project.json"): string[] {
	return HINTS(mountedIn)
		.filter(([pattern]) => pattern.test(output))
		.map(([, hint]) => `Hint: ${hint}`);
}
