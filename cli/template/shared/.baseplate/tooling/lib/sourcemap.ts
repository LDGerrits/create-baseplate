export interface SourcemapNode {
	name: string;
	className: string;
	filePaths?: string[];
	children?: SourcemapNode[];
}

/**
 * One sourcemap of several places' trees, a node per instance path: luau-lsp reads one sourcemap, so
 * an editor that opens any place's file finds it where that place puts it.
 */
export function mergeSourcemaps(maps: SourcemapNode[]): SourcemapNode | undefined {
	const [first, ...rest] = maps;
	if (first === undefined) return undefined;
	const merged: SourcemapNode = structuredClone(first);
	for (const map of rest) mergeInto(merged, map);
	return merged;
}

function mergeInto(into: SourcemapNode, from: SourcemapNode) {
	for (const child of from.children ?? []) {
		const same = into.children?.find(
			(existing) => existing.name === child.name && existing.className === child.className,
		);
		const sameFiles = String(same?.filePaths ?? []) === String(child.filePaths ?? []);
		// luau-lsp reads one file per node: another place's file at the same path is a node of its own.
		if (same !== undefined && sameFiles) mergeInto(same, child);
		else {
			into.children ??= [];
			into.children.push(structuredClone(child));
		}
	}
}
