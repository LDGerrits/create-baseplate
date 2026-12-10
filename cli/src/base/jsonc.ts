export interface JsoncObject {
	/** Where the object's `{` is. */
	open: number;
	/** The object's own keys, each with where its value starts. */
	keys: Map<string, number>;
}

const TOKEN = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|[{}[\]:]|[^\s"{}[\]:/,]+|[\s\S]/g;

const isBlank = (token: string) => /^(\s|\/\/|\/\*)/.test(token);

/** Finds places in JSON with comments, so it can be edited as text and keep them. */
export function readJsonc(text: string): JsoncObject | undefined {
	const tokens = [...text.matchAll(TOKEN)].filter((match) => !isBlank(match[0]));
	if (tokens[0]?.[0] !== "{") return undefined;
	const keys = new Map<string, number>();
	let depth = 0;
	tokens.forEach((token, i) => {
		const [word] = token;
		if (word === "{" || word === "[") depth++;
		else if (word === "}" || word === "]") depth--;
		else if (depth === 1 && word.startsWith('"') && tokens[i + 1]?.[0] === ":") {
			const value = tokens[i + 2];
			if (value !== undefined) keys.set(word.slice(1, -1), value.index);
		}
	});
	return { open: tokens[0].index, keys };
}
