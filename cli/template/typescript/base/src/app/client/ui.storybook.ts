import type { Storybook } from "@rbxts/ui-labs";

export = {
	name: "my-game",
	storyRoots: [
		script.Parent,
		...["features", "game", "platform"].map((layer) => script.Parent?.Parent?.FindFirstChild(layer)),
	].filterUndefined(),
} satisfies Storybook;
