import React, { useState } from "@rbxts/react";

export function MenuToggle() {
	const [open, setOpen] = useState(false);
	return (
		<textbutton
			Size={UDim2.fromOffset(120, 40)}
			Text={open ? "Close" : "Menu"}
			Event={{ Activated: () => setOpen(!open) }}
		/>
	);
}
