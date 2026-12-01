import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { CreateReactStory } from "@rbxts/ui-labs";
import { ErrorBoundary } from "./error-boundary";
import { Text } from "./text";

function Broken({ fail }: { fail: boolean }) {
	if (fail) error("this screen is broken");
	return <Text text="This screen works." />;
}

export = CreateReactStory({ react: React, reactRoblox: ReactRoblox, controls: { fail: true } }, ({ controls }) => (
	<ErrorBoundary>
		<Broken fail={controls.fail} />
	</ErrorBoundary>
));
