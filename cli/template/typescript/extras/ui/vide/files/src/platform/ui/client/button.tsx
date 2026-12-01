import Vide from "@rbxts/vide";
import { playSound } from "../../sound/client/sound";

/**
 * What every button plays when pressed: a sound every Roblox client has. Put the game's own uploaded
 * click here (`rbxassetid://…`).
 */
const CLICK_SOUND = "rbxasset://sounds/volume_slider.ogg";

export interface ButtonProps {
	text: string | (() => string);
	onClick: () => void;
	/** Whether it can be pressed now; dimmed while it can't. */
	enabled?: () => boolean;
	layoutOrder?: number;
	/** The sound it plays when pressed, in the UI group: another id, or false for none. */
	clickSound?: string | false;
}

/** The game's button: one look for every screen. */
export function Button({
	text,
	onClick,
	enabled = () => true,
	layoutOrder = 0,
	clickSound = CLICK_SOUND,
}: ButtonProps) {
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
				if (!enabled()) return;
				if (clickSound !== false) playSound(clickSound, "UI");
				onClick();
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
