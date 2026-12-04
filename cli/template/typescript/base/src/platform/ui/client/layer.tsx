// no-story: a ScreenGui, which a story can't show.
import React, { type PropsWithChildren } from "@rbxts/react";

export function Layer({ children }: PropsWithChildren) {
	return (
		<screengui ResetOnSpawn={false} IgnoreGuiInset ZIndexBehavior="Sibling">
			{children}
		</screengui>
	);
}
