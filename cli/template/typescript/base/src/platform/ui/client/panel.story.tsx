import React from "@rbxts/react";
import ReactRoblox from "@rbxts/react-roblox";
import { CreateReactStory } from "@rbxts/ui-labs";
import { Button } from "./button";
import { Panel } from "./panel";
import { Text } from "./text";
import { theme } from "./theme";

export = CreateReactStory({ react: React, reactRoblox: ReactRoblox, controls: { row: false } }, ({ controls }) => (
	<Panel direction={controls.row ? "row" : "column"}>
		<Text text="Daily reward" size="title" bold={true} layoutOrder={1} />
		<Text text="Come back tomorrow for more." color={theme.color.mutedText} layoutOrder={2} />
		<Button
			text="Claim 100 coins"
			layoutOrder={3}
			onClick={() => {
				print("claimed");
			}}
		/>
	</Panel>
));
