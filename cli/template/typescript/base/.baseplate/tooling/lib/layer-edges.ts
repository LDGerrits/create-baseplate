// The imports between the game's modules, and the zones eslint.config.ts gives
// import-x/no-restricted-paths so that imports only go down the layers (layers.ts).
import path from "node:path";
import { typescriptCode } from "./code.ts";
import { LAYERS, type Layer } from "./layers.ts";

const FORBIDDEN: Record<Layer, { from: Layer[]; message: string }> = {
	app: { from: [], message: "" },
	features: {
		from: ["app"],
		message:
			"A feature never imports app/, which only starts it. Move what it needs into the feature, game/<system>/ or platform/<module>/.",
	},
	game: {
		from: ["features", "app"],
		message:
			"game/ never knows a feature or app/: have the feature register with game/<system> (a registry in game/), or move the code into the feature.",
	},
	platform: {
		from: ["game", "features", "app"],
		message:
			"platform/ is game-agnostic and never imports game/, features/ or app/: move the code into game/<system>/, or pass what it needs in as arguments.",
	},
};

export function layerZones(roots: string[], places: string[] = []) {
	const zones: { target: string; from: string; message: string }[] = [];
	for (const layer of LAYERS) {
		const { from, message } = FORBIDDEN[layer];
		for (const root of roots) {
			for (const upper of from) {
				for (const other of roots) {
					zones.push({ target: `./${root}/${layer}/**`, from: `./${other}/${upper}/**`, message });
				}
			}
		}
	}
	for (const place of places) {
		zones.push({
			target: "./projects/common/**",
			from: `./projects/${place}/**`,
			message: `The shared code never imports a place: projects/${place} imports it, and the other places lack ${place}'s code. Move what both need into projects/common/src.`,
		});
		for (const other of places.filter((name) => name !== place)) {
			zones.push({
				target: `./projects/${place}/**`,
				from: `./projects/${other}/**`,
				message: `A place never imports another place: move what ${place} and ${other} share into projects/common/src.`,
			});
		}
	}
	return zones;
}

const SPECIFIER = /\b(?:import|export)\b(?:[^"';]*?\bfrom)?\s*["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;

export function importEdges(sources: Map<string, string>): [string, string][] {
	const edges: [string, string][] = [];
	for (const [file, source] of sources) {
		const text = typescriptCode(source);
		const dir = file.slice(0, file.lastIndexOf("/"));
		for (const match of text.matchAll(SPECIFIER)) {
			const specifier = match[1] ?? match[2];
			if (specifier === undefined || !specifier.startsWith(".")) continue;
			const base = path.posix.join(dir, specifier);
			const target = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((candidate) =>
				sources.has(candidate),
			);
			if (target !== undefined) edges.push([file, target]);
		}
	}
	return edges;
}
