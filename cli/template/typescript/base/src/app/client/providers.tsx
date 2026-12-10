import React, { type PropsWithChildren } from "@rbxts/react";
import { RemProvider } from "../../ui/client/rem";

export function Providers({ children }: PropsWithChildren) {
	return <RemProvider>{children}</RemProvider>;
}
