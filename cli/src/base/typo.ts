/** Whether `a` is `b` with one letter added, dropped, changed, or two side by side swapped. */
export function oneTypoFrom(a: string, b: string): boolean {
	if (a === b || Math.abs(a.length - b.length) > 1) return false;
	if (a.length === b.length) {
		const diff = [...a].flatMap((letter, i) => (letter === b[i] ? [] : [i]));
		const [i = 0, j = 0] = diff;
		return diff.length === 1 || (diff.length === 2 && j === i + 1 && a[i] === b[j] && a[j] === b[i]);
	}
	const [short, long] = a.length < b.length ? [a, b] : [b, a];
	return [...long].some((_, i) => long.slice(0, i) + long.slice(i + 1) === short);
}
