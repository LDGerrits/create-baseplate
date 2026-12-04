import Vide from "@rbxts/vide";
import { useRem } from "../../../platform/ui/client/rem";

export function Coins({ amount }: { amount: () => number }) {
	const rem = useRem();
	return (
		<textlabel
			Text={() => `${amount()} coins`}
			FontFace={Font.fromEnum(Enum.Font.BuilderSansBold)}
			TextSize={() => rem(1.5)}
			TextColor3={new Color3(1, 1, 1)}
			TextStrokeTransparency={0.5}
			BackgroundTransparency={1}
			AnchorPoint={new Vector2(1, 0)}
			Position={() => new UDim2(1, -rem(1), 0, rem(1))}
			AutomaticSize="XY"
		/>
	);
}
