/** JSON as the template writes it. */
export const jsonText = (value: unknown) => `${JSON.stringify(value, undefined, "\t")}\n`;

export function stringifyLike(value: unknown, original: string | undefined): string {
	if (original === undefined) return jsonText(value);
	const eol = original.includes("\r\n") ? "\r\n" : "\n";
	const body = original.replace(/\s+$/, "");
	const indent = /^([ \t]+)"/m.exec(body)?.[1];
	const oneLine = !body.includes("\n");
	const text = JSON.stringify(value, undefined, oneLine ? undefined : (indent ?? "\t"));
	const final = original === body ? "" : eol;
	return `${text.replaceAll("\n", eol)}${final}`;
}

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
