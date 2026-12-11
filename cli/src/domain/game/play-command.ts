/** Opens the game in a window of its own, which needs no Studio. A multi-place game names the place. */
export const playCommand = (place: string) => `mise run play -- ${place === "" ? "" : `${place} `}--window`;
