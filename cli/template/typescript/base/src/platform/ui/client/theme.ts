/**
 * The game's look, in one place: every primitive reads its colours, fonts and corners from here, so
 * restyling the game is an edit to this file. Sizes are in rem (see `rem.tsx`), not pixels.
 */
export const theme = {
	color: {
		/** Behind a screen's content: a panel, a dialog. */
		surface: Color3.fromRGB(24, 26, 33),
		/** A raised part of a surface: a card, a secondary button. */
		raised: Color3.fromRGB(43, 47, 58),
		text: Color3.fromRGB(242, 243, 247),
		mutedText: Color3.fromRGB(160, 165, 180),
		/** The one colour that asks to be pressed. */
		accent: Color3.fromRGB(64, 132, 245),
		accentText: Color3.fromRGB(255, 255, 255),
		success: Color3.fromRGB(70, 190, 110),
		danger: Color3.fromRGB(230, 80, 80),
		/** What can't be used now: a disabled button. */
		disabled: Color3.fromRGB(85, 88, 98),
	},
	font: {
		body: Font.fromName("BuilderSans", Enum.FontWeight.Medium),
		bold: Font.fromName("BuilderSans", Enum.FontWeight.Bold),
	},
	/** Text sizes in rem. */
	textSize: {
		small: 0.875,
		body: 1,
		title: 1.5,
	},
	/** Corner radius and padding in rem. */
	radius: 0.5,
	padding: 0.75,
	/** Transparency of a surface over the game world. */
	surfaceTransparency: 0.1,
} as const;
