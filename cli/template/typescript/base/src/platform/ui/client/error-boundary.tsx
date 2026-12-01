import React, { Component, type ErrorInfo, ReactComponent, type ReactNode } from "@rbxts/react";
import { Panel } from "./panel";
import { Text } from "./text";
import { theme } from "./theme";

export interface ErrorBoundaryProps {
	children?: ReactNode;
	/** What the player sees in place of the part that failed; a small notice by default. */
	fallback?: ReactNode;
}

interface ErrorBoundaryState {
	failed: boolean;
}

/**
 * Keeps one broken screen from taking the whole UI down: when a component under it throws while
 * rendering, it shows `fallback` in its place and warns with the error and the component stack, which
 * the game's error report collects. Wrap each screen in the root in one.
 */
// React Lua builds class components itself: @ReactComponent hands it this class.
@ReactComponent
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
	override state: ErrorBoundaryState = { failed: false };

	override componentDidCatch(thrown: unknown, info: ErrorInfo) {
		warn(`A UI component failed: ${tostring(thrown)}${info.componentStack}`);
		this.setState({ failed: true });
	}

	override render() {
		if (!this.state.failed) return this.props.children;
		return (
			this.props.fallback ?? (
				<Panel>
					<Text text="This part of the screen couldn't load." color={theme.color.danger} />
				</Panel>
			)
		);
	}
}
