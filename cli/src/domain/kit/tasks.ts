/**
 * The kit's tasks are `.baseplate/tooling/tasks.toml`, which a game's `mise.toml` includes
 * (`[task_config]`). A task file names each task by its table: `[check]`, `["test:engine"]`; a
 * `mise.toml` writes `[tasks.check]`.
 */
export const TASK_CONFIG = `[task_config]
# Baseplate's tasks. A task of the same name in this file takes precedence over Baseplate's.
includes = [".baseplate/tooling/tasks.toml"]
`;

interface Table {
	/** The task's name, or undefined for text before the first table. */
	name: string | undefined;
	/** The table as written, from its header to the next table. */
	text: string;
}

/** `[name]`, `["name"]`, `[tasks.name]` or `[tasks."name"]`, as the name it gives a task. */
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

/** The task file without the tasks `names` lists. */
export function removeTasks(tasks: string, names: readonly string[]): string {
	const left = new Set(names);
	return tidy(
		tablesOf(tasks, "")
			.filter((table) => table.name === undefined || !left.has(table.name))
			.map((table) => table.text)
			.join(""),
	);
}

/**
 * A `mise.toml` of a game made before the kit's tasks moved into `.baseplate/tooling/tasks.toml`,
 * made like a new game's: its tasks that are the kit's as they stand are dropped (a task the game
 * changed stays, and takes precedence over the kit's), and the include is added. Undefined when
 * nothing changes.
 */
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
