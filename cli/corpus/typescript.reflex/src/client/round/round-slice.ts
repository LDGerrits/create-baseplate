import { createProducer } from "@rbxts/reflex";

export interface RoundState {
	readonly secondsLeft: number | undefined;
}

const initialState: RoundState = { secondsLeft: undefined };

export const roundSlice = createProducer(initialState, {
	setSecondsLeft: (state, secondsLeft: number | undefined): RoundState => ({ ...state, secondsLeft }),
});

export const selectSecondsLeft = (state: { readonly round: RoundState }) => state.round.secondsLeft;
