/**
 * A JSON file's text with a change made to its value, in the file's own style: its indentation (none,
 * for a file on one line), its line endings and whether it ends in a newline. Rewriting a file the
 * user keeps in its own style would change every line of it.
 */
export function stringifyLike(value: unknown, original: string | undefined): string {
	if (original === undefined) return `${JSON.stringify(value, undefined, "\t")}\n`;
	const eol = original.includes("\r\n") ? "\r\n" : "\n";
	const body = original.replace(/\s+$/, "");
	const indent = /^([ \t]+)"/m.exec(body)?.[1];
	const oneLine = !body.includes("\n");
	const text = JSON.stringify(value, undefined, oneLine ? undefined : (indent ?? "\t"));
	const final = original === body ? "" : eol;
	return `${text.replaceAll("\n", eol)}${final}`;
}

/**
 * `ours` with what `theirs` has that it lacks: an object takes the missing keys and merges the ones
 * both have; an array takes the elements it doesn't hold yet, after its own; anything else stays as
 * `ours` has it. Where nothing is missing the result equals `ours`.
 */
export function mergeJson(ours: unknown, theirs: unknown): unknown {
	if (Array.isArray(ours) && Array.isArray(theirs)) {
		const have = new Set(ours.map((item) => JSON.stringify(item)));
		return [...ours, ...theirs.filter((item) => !have.has(JSON.stringify(item)))];
	}
	if (isObject(ours) && isObject(theirs)) {
		const merged: Record<string, unknown> = { ...ours };
		for (const [key, value] of Object.entries(theirs)) {
			merged[key] = key in merged ? mergeJson(merged[key], value) : value;
		}
		return merged;
	}
	return ours;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
