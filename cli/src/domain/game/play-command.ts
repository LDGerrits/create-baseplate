import { type AddOnChoices, isMultiPlace } from "../add-ons/questions.ts";
import { PLACES } from "../places/place-steps.ts";

/** The place that the commands to play a new game name; empty in a game with one place. */
export const startPlace = (chosen: Partial<AddOnChoices>) => (isMultiPlace(chosen) ? (PLACES[0] ?? "") : "");

/** Opens the game in a window of its own, which needs no Studio. */
export const playCommand = (place: string) => `mise run play ${place === "" ? "" : `${place} `}--window`;

export const devCommand = (place: string) => (place === "" ? "mise run dev" : `mise run dev ${place}`);
