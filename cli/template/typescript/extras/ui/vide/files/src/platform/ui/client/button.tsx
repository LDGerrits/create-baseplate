import Vide, { source, spring } from "@rbxts/vide";
import { playSound } from "../../sound/client/sound";
import { springs } from "./springs";
import { theme } from "./theme";
import { useRem } from "./use-rem";

/**
 * What every button plays when pressed: a sound every Roblox client has. Put the game's own uploaded
 * click here (`rbxassetid://…`).
 */
const CLICK_SOUND = "rbxasset://sounds/volume_slider.ogg";

const WHITE = Color3.fromRGB(255, 255, 255);

export interface ButtonProps {
	text: string | (() => string);
	onClick: () => void;
	/** Whether it can be pressed now; greyed out while it can't. */
	enabled?: () => boolean;
	/** `primary` for the one action a screen asks for, `secondary` for the rest. */
	variant?: "primary" | "secondary";
	layoutOrder?: number;
	/** The sound it plays when pressed, in the UI group: another id, or false for none. */
	clickSound?: string | false;
}

/**
 * The game's button: one look for every screen. It grows a little under the pointer, sinks when
 * pressed and springs back.
 */
export function Button({
	text,
	onClick,
	enabled = () => true,
	variant = "primary",
	layoutOrder = 0,
	clickSound = CLICK_SOUND,
}: ButtonProps) {
	const rem = useRem();
	const hovered = source(false);
	const pressed = source(false);
	const [scale] = spring(
		() => (!enabled() ? 1 : pressed() ? 0.94 : hovered() ? 1.04 : 1),
		springs.bouncy.period,
		springs.bouncy.damping,
	);
	const [highlight] = spring(
		() => (enabled() && hovered() ? 1 : 0),
		springs.responsive.period,
		springs.responsive.damping,
	);
	const color = () =>
		!enabled() ? theme.color.disabled : variant === "primary" ? theme.color.accent : theme.color.raised;

	return (
		<textbutton
			Size={() => UDim2.fromOffset(0, rem(3))}
			AutomaticSize={Enum.AutomaticSize.X}
			LayoutOrder={layoutOrder}
			Text={text}
			FontFace={theme.font.bold}
			TextSize={() => rem(theme.textSize.body)}
			TextColor3={variant === "primary" ? theme.color.accentText : theme.color.text}
			AutoButtonColor={false}
			BackgroundColor3={() => color().Lerp(WHITE, highlight() * 0.12)}
			BorderSizePixel={0}
			MouseEnter={() => hovered(true)}
			MouseLeave={() => {
				hovered(false);
				pressed(false);
			}}
			MouseButton1Down={() => pressed(true)}
			MouseButton1Up={() => pressed(false)}
			Activated={() => {
				if (!enabled()) return;
				if (clickSound !== false) playSound(clickSound, "UI");
				onClick();
			}}
		>
			<uiscale Scale={scale} />
			<uicorner CornerRadius={() => new UDim(0, rem(theme.radius))} />
			<uipadding
				PaddingLeft={() => new UDim(0, rem(1.25))}
				PaddingRight={() => new UDim(0, rem(1.25))}
			/>
			<uisizeconstraint MinSize={() => new Vector2(rem(8), 0)} />
		</textbutton>
	);
}
