import { generators } from "../../.github/scripts/generate-matrix.ts";

export const MAIN_VARIANTS: string[][] = Object.values(generators).flatMap((generator) =>
	generator.main.map((flags) => flags.split(" ").filter((flag) => flag !== "")),
);
