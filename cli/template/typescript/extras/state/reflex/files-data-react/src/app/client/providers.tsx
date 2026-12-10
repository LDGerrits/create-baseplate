import React, { type PropsWithChildren } from "@rbxts/react";
import { ReflexProvider } from "@rbxts/react-reflex";
import { RemProvider } from "../../ui/client/rem";
import { store } from "./store";

export function Providers({ children }: PropsWithChildren) {
	return (
		<ReflexProvider producer={store}>
			<RemProvider>{children}</RemProvider>
		</ReflexProvider>
	);
}
