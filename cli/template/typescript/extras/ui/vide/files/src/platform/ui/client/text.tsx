import Vide from "@rbxts/vide";
import { theme } from "./theme";
import { useRem } from "./use-rem";

export interface TextProps {
	text: string | (() => string);
	/** A size from the theme, in rem. */
	size?: keyof typeof theme.textSize;
	color?: Color3 | (() => Color3);
	bold?: boolean;
	alignment?: Enum.TextXAlignment;
	/** Wraps to the width of its parent and grows to fit its lines; without it, it fits its text on one line. */
	wrap?: boolean;
	layoutOrder?: number;
}

/** A line or paragraph of text in the game's font, sized in rem, sizing itself to what it holds. */
export function Text({
	text,
	size = "body",
	color = theme.color.text,
	bold = false,
	alignment = Enum.TextXAlignment.Left,
	wrap = false,
	layoutOrder = 0,
}: TextProps) {
	const rem = useRem();
	return (
		<textlabel
			Text={text}
			FontFace={bold ? theme.font.bold : theme.font.body}
			TextSize={() => rem(theme.textSize[size])}
			TextColor3={color}
			TextXAlignment={alignment}
			TextWrapped={wrap}
			AutomaticSize={wrap ? Enum.AutomaticSize.Y : Enum.AutomaticSize.XY}
			Size={wrap ? UDim2.fromScale(1, 0) : UDim2.fromScale(0, 0)}
			BackgroundTransparency={1}
			LayoutOrder={layoutOrder}
		/>
	);
}
