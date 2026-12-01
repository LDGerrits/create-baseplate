import { CreateVideStory } from "@rbxts/ui-labs";
import Vide from "@rbxts/vide";
import { Button } from "./button";
import { Panel } from "./panel";
import { Text } from "./text";
import { theme } from "./theme";

export = CreateVideStory({ vide: Vide, controls: { row: false } }, ({ controls }) => (
	<Panel direction={controls.row() ? "row" : "column"}>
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
