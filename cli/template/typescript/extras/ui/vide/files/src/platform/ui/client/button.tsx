import Vide from "@rbxts/vide";

export interface ButtonProps {
	text: string | (() => string);
	onClick: () => void;
	/** Whether it can be pressed now; dimmed while it can't. */
	enabled?: () => boolean;
	layoutOrder?: number;
}

/** The game's button: one look for every screen. */
export function Button({ text, onClick, enabled = () => true, layoutOrder = 0 }: ButtonProps) {
	return (
		<textbutton
			Size={UDim2.fromOffset(200, 48)}
			LayoutOrder={layoutOrder}
			Text={text}
			TextScaled={true}
			TextColor3={Color3.fromRGB(255, 255, 255)}
			AutoButtonColor={enabled}
			BackgroundColor3={() => (enabled() ? Color3.fromRGB(60, 130, 220) : Color3.fromRGB(90, 90, 90))}
			Activated={() => {
				if (enabled()) onClick();
			}}
		>
			<uicorner CornerRadius={new UDim(0, 8)} />
			<uipadding
				PaddingTop={new UDim(0, 8)}
				PaddingBottom={new UDim(0, 8)}
				PaddingLeft={new UDim(0, 12)}
				PaddingRight={new UDim(0, 12)}
			/>
		</textbutton>
	);
}
