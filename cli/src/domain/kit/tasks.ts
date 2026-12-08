export const TASK_CONFIG = `[task_config]
includes = [".baseplate/tooling/tasks.toml"]
`;

interface Table {
	name: string | undefined;
	text: string;
}

const taskName = (header: string, prefix: string) =>
	new RegExp(`^\\[${prefix}(?:"([^"]+)"|([\\w:-]+))\\]\\s*$`)
		.exec(header)
		?.slice(1)
		.find((name) => name !== undefined);

function tablesOf(text: string, prefix: string): Table[] {
	const starts = [...text.matchAll(/^\[.*$/gm)].map((match) => match.index ?? 0);
	const cuts = [0, ...starts.filter((at) => at > 0), text.length];
	return cuts.slice(0, -1).map((from, i) => {
		const part = text.slice(from, cuts[i + 1]);
		return { name: part.startsWith("[") ? taskName(part.split("\n")[0] ?? "", prefix) : undefined, text: part };
	});
}

const tidy = (text: string) => `${text.replace(/\n+$/, "")}\n`;

export function removeTasks(tasks: string, names: readonly string[]): string {
	const left = new Set(names);
	return tidy(
		tablesOf(tasks, "")
			.filter((table) => table.name === undefined || !left.has(table.name))
			.map((table) => table.text)
			.join(""),
	);
}

export function migrateMise(mise: string, kitTasks: string): string | undefined {
	const kit = new Map(
		tablesOf(kitTasks, "").flatMap((table) => (table.name === undefined ? [] : [[table.name, table]])),
	);
	const same = (table: Table) => {
		const own = kit.get(table.name ?? "");
		const body = (text: string) => text.split("\n").slice(1).join("\n").replace(/\n+$/, "");
		return own !== undefined && body(own.text) === body(table.text);
	};
	const tables = tablesOf(mise, "tasks\\.");
	let text = tables
		.filter((table) => table.name === undefined || !same(table))
		.map((table) => table.text)
		.join("");
	if (!/^\[task_config\]/m.test(text)) {
		const own = text.search(/^\[tasks[.\]]/m);
		text =
			own === -1
				? `${text.replace(/\n+$/, "")}\n\n${TASK_CONFIG}`
				: `${text.slice(0, own)}${TASK_CONFIG}\n${text.slice(own)}`;
	}
	text = tidy(text);
	return text === mise ? undefined : text;
}
