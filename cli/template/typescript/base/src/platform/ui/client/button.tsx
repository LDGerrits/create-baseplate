import { useMotion } from "@rbxts/pretty-react-hooks";
import React, { useEffect, useRef } from "@rbxts/react";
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
	text: string;
	onClick: () => void;
	/** Whether it can be pressed now; greyed out while it can't. */
	enabled?: boolean;
	/** `primary` for the one action a screen asks for, `secondary` for the rest. */
	variant?: "primary" | "secondary";
	layoutOrder?: number;
	/** The sound it plays when pressed, in the UI group: another id, or false for none. */
	clickSound?: string | false;
}

/**
 * The game's button: one look for every screen. It grows a little under the pointer, sinks when
 * pressed and springs back, with Ripple's springs driving bindings.
 */
export function Button({
	text,
	onClick,
	enabled = true,
	variant = "primary",
	layoutOrder = 0,
	clickSound = CLICK_SOUND,
}: ButtonProps) {
	const rem = useRem();
	const [scale, scaleMotion] = useMotion(1);
	const [highlight, highlightMotion] = useMotion(0);
	const hoveredRef = useRef(false);

	// The handlers set the springs' goals directly: the button moves without re-rendering.
	const settle = (pressed: boolean) => {
		if (!enabled) return;
		const goal = pressed ? 0.94 : hoveredRef.current ? 1.04 : 1;
		scaleMotion.spring(goal, pressed ? springs.responsive : springs.bouncy);
		highlightMotion.spring(hoveredRef.current ? 1 : 0, springs.responsive);
	};
	useEffect(() => {
		if (enabled) return;
		scaleMotion.spring(1, springs.responsive);
		highlightMotion.spring(0, springs.responsive);
	}, [enabled, scaleMotion, highlightMotion]);

	const events = {
		MouseEnter: () => {
			hoveredRef.current = true;
			settle(false);
		},
		MouseLeave: () => {
			hoveredRef.current = false;
			settle(false);
		},
		MouseButton1Down: () => {
			settle(true);
		},
		MouseButton1Up: () => {
			settle(false);
		},
		Activated: () => {
			if (!enabled) return;
			if (clickSound !== false) playSound(clickSound, "UI");
			onClick();
		},
	};
	const color = !enabled ? theme.color.disabled : variant === "primary" ? theme.color.accent : theme.color.raised;
	return (
		<textbutton
			Size={UDim2.fromOffset(0, rem(3))}
			AutomaticSize={Enum.AutomaticSize.X}
			LayoutOrder={layoutOrder}
			Text={text}
			FontFace={theme.font.bold}
			TextSize={rem(theme.textSize.body)}
			TextColor3={variant === "primary" ? theme.color.accentText : theme.color.text}
			AutoButtonColor={false}
			BackgroundColor3={highlight.map((amount) => color.Lerp(WHITE, amount * 0.12))}
			BorderSizePixel={0}
			Event={events}
		>
			<uiscale Scale={scale} />
			<uicorner CornerRadius={new UDim(0, rem(theme.radius))} />
			<uipadding PaddingLeft={new UDim(0, rem(1.25))} PaddingRight={new UDim(0, rem(1.25))} />
			<uisizeconstraint MinSize={new Vector2(rem(8), 0)} />
		</textbutton>
	);
}
