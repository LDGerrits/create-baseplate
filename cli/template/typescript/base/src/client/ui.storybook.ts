import type { Storybook } from "@rbxts/ui-labs";

export = {
	name: "my-game",
	storyRoots: [script.Parent].filterUndefined(),
} satisfies Storybook;
