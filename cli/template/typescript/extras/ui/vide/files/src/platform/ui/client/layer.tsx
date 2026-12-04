// no-story: a ScreenGui, which a story can't show.
import Vide from "@rbxts/vide";

export function Layer({ children }: { children?: Vide.Node }) {
	return (
		<screengui ResetOnSpawn={false} IgnoreGuiInset ZIndexBehavior="Sibling">
			{children}
		</screengui>
	);
}
