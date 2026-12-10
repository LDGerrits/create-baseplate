import React, { type PropsWithChildren } from "@rbxts/react";
import { RemProvider } from "./ui/rem";

export function Providers({ children }: PropsWithChildren) {
	return <RemProvider>{children}</RemProvider>;
}
