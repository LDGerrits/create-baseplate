import React, { type PropsWithChildren } from "@rbxts/react";
import { ReflexProvider } from "@rbxts/react-reflex";
import { store } from "./store";
import { RemProvider } from "./ui/rem";

export function Providers({ children }: PropsWithChildren) {
	return (
		<ReflexProvider producer={store}>
			<RemProvider>{children}</RemProvider>
		</ReflexProvider>
	);
}
