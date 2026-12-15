import React from "@rbxts/react";
import { useRem } from "../ui/rem";

const GOLD = Color3.fromRGB(255, 196, 40);
const GOLD_EDGE = Color3.fromRGB(184, 128, 0);

export function Coins({ amount }: { amount: number }) {
	const rem = useRem();
	return (
		<frame
			key="Coins"
			AnchorPoint={new Vector2(1, 1)}
			Position={new UDim2(1, -rem(1.5), 1, -rem(1.5))}
			AutomaticSize="XY"
			BackgroundColor3={Color3.fromRGB(16, 18, 22)}
			BackgroundTransparency={0.35}
		>
			<uicorner CornerRadius={new UDim(0, rem(0.75))} />
			<uipadding
				PaddingTop={new UDim(0, rem(0.5))}
				PaddingBottom={new UDim(0, rem(0.5))}
				PaddingLeft={new UDim(0, rem(0.75))}
				PaddingRight={new UDim(0, rem(1))}
			/>
			<uilistlayout
				FillDirection="Horizontal"
				SortOrder="LayoutOrder"
				VerticalAlignment="Center"
				Padding={new UDim(0, rem(0.5))}
			/>
			<frame key="Coin" LayoutOrder={1} Size={UDim2.fromOffset(rem(2), rem(2))} BackgroundColor3={GOLD}>
				<uicorner CornerRadius={new UDim(1, 0)} />
				<uistroke Color={GOLD_EDGE} Thickness={rem(0.2)} />
			</frame>
			<textlabel
				key="Amount"
				LayoutOrder={2}
				Text={tostring(amount)}
				FontFace={Font.fromEnum(Enum.Font.BuilderSansBold)}
				TextSize={rem(2.75)}
				TextColor3={new Color3(1, 1, 1)}
				BackgroundTransparency={1}
				AutomaticSize="XY"
			/>
		</frame>
	);
}
