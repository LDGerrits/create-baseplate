import Vide from "@rbxts/vide";
import { theme } from "./theme";
import { useRem } from "./use-rem";

export interface PanelProps {
	children?: Vide.Node;
	/** Fixed size; without it, the panel grows to fit what it holds. */
	size?: UDim2;
	position?: UDim2 | (() => UDim2);
	anchorPoint?: Vector2;
	/** How its children are laid out: in a column (the default) or a row, half a rem apart. */
	direction?: "column" | "row";
	layoutOrder?: number;
}

/**
 * The surface a screen's content sits on: the theme's colour, rounded corners and padding, and its
 * children in a column or a row. Their order is their `LayoutOrder`.
 */
export function Panel({ children, size, position, anchorPoint, direction = "column", layoutOrder = 0 }: PanelProps) {
	const rem = useRem();
	const padding = () => new UDim(0, rem(theme.padding));
	return (
		<frame
			Size={size ?? UDim2.fromScale(0, 0)}
			AutomaticSize={size === undefined ? Enum.AutomaticSize.XY : Enum.AutomaticSize.None}
			Position={position ?? UDim2.fromScale(0, 0)}
			AnchorPoint={anchorPoint ?? Vector2.zero}
			BackgroundColor3={theme.color.surface}
			BackgroundTransparency={theme.surfaceTransparency}
			BorderSizePixel={0}
			LayoutOrder={layoutOrder}
		>
			<uicorner CornerRadius={() => new UDim(0, rem(theme.radius))} />
			<uipadding PaddingTop={padding} PaddingBottom={padding} PaddingLeft={padding} PaddingRight={padding} />
			<uilistlayout
				FillDirection={direction === "row" ? Enum.FillDirection.Horizontal : Enum.FillDirection.Vertical}
				Padding={() => new UDim(0, rem(0.5))}
				SortOrder={Enum.SortOrder.LayoutOrder}
				VerticalAlignment={Enum.VerticalAlignment.Center}
			/>
			{children}
		</frame>
	);
}
