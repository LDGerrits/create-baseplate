/**
 * Replaces the Markdown section under `## <heading>`, up to the next `## ` heading, with `section`.
 * `where` names the text in the error.
 */
export function replaceSection(text: string, heading: string, section: string, where: string): string {
	const start = text.indexOf(`\n## ${heading}\n`) + 1;
	if (start === 0) throw new Error(`${where} has no "## ${heading}" section to replace`);
	const next = text.indexOf("\n## ", start);
	const end = next === -1 ? text.length : next + 1;
	return `${text.slice(0, start)}${section.trim()}\n${next === -1 ? "" : "\n"}${text.slice(end)}`;
}

/** Replaces the first `from` in `text` with `to`. `where` names the text in the error. */
export function replaceExact(text: string, from: string, to: string, where: string): string {
	if (!text.includes(from)) throw new Error(`${where} no longer has the text to replace: ${from}`);
	return text.replace(from, () => to);
}

const LINE_WHEN = /\s*<!-- when: (.+?) -->\s*$/;
const BLOCK_WHEN = /^<!-- when: (.+?) -->\s*$/;
const BLOCK_END = /^<!-- end -->\s*$/;

/**
 * A marked text with the lines and blocks whose condition fails left out and the markers stripped. A
 * line's marker, `<!-- when: … -->`, comes at its end; a block is its own `<!-- when: … -->` line to an
 * `<!-- end -->` line. `holds` decides a condition, the text between `when:` and `-->`.
 */
export function keepMarked(text: string, holds: (condition: string) => boolean): string {
	const out: string[] = [];
	const open: boolean[] = [];
	for (const line of text.split("\n")) {
		const block = BLOCK_WHEN.exec(line)?.[1];
		if (block !== undefined) {
			open.push(holds(block));
			continue;
		}
		if (BLOCK_END.test(line)) {
			open.pop();
			continue;
		}
		if (!open.every(Boolean)) continue;
		const when = LINE_WHEN.exec(line)?.[1];
		if (when !== undefined && !holds(when)) continue;
		out.push(line.replace(LINE_WHEN, ""));
	}
	// A block left out must not leave two blank lines where it was.
	return out.join("\n").replace(/\n{3,}/g, "\n\n");
}
