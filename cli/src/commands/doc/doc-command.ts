import fs from "node:fs";
import path from "node:path";
import { cliCommand } from "../../base/cli-command.ts";
import { printJsonError } from "../../base/logger.ts";

interface Topic {
	topic: string;
	title: string;
	description: string;
}

interface Index {
	url: string | null;
	topics: Topic[];
}

function distance(a: string, b: string): number {
	let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		for (let j = 1; j <= b.length; j++) {
			current[j] = Math.min(
				(previous[j] ?? 0) + 1,
				(current[j - 1] ?? 0) + 1,
				(previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
			);
		}
		previous = current;
	}
	return previous[b.length] ?? 0;
}

export function closestTopic(name: string, topics: readonly string[]): string | undefined {
	const prefixed = topics.find((topic) => topic.startsWith(name));
	if (prefixed !== undefined) return prefixed;
	const edits = (topic: string) => Math.min(distance(name, topic), distance(name, topic.slice(0, name.length)));
	const ranked = topics.map((topic) => ({ topic, edits: edits(topic) })).sort((a, b) => a.edits - b.edits)[0];
	return ranked !== undefined && ranked.edits <= Math.max(2, Math.floor(name.length / 3)) ? ranked.topic : undefined;
}

export function runDoc(docsDir: string, args: readonly string[]): number {
	const json = args.includes("--json");
	const [given, ...extra] = args.filter((arg) => arg !== "--json" && arg !== "--help" && arg !== "-h");
	const index = JSON.parse(fs.readFileSync(path.join(docsDir, "topics.json"), "utf8")) as Index;
	const names = index.topics.map((topic) => topic.topic);
	const fail = (message: string) => {
		if (json) printJsonError(message);
		else console.error(message);
		return 1;
	};

	if (extra.length > 0) return fail(`doc takes one topic: ${cliCommand("doc <topic>")}`);
	if (given === undefined) {
		if (json) {
			console.log(
				JSON.stringify({ ok: true, ...(index.url === null ? {} : { url: index.url }), topics: index.topics }),
			);
			return 0;
		}
		const width = Math.max(...names.map((name) => name.length));
		console.log(`Baseplate's docs, for this version. Read one with ${cliCommand("doc <topic>")}:\n`);
		for (const topic of index.topics) console.log(`  ${topic.topic.padEnd(width)}  ${topic.description}`);
		if (index.url !== null) console.log(`\nOnline: ${index.url}`);
		return 0;
	}

	const topic = given.toLowerCase();
	if (!names.includes(topic)) {
		const closest = closestTopic(topic, names);
		return fail(
			`No topic "${given}". ${closest === undefined ? `The topics are ${names.join(", ")}.` : `Did you mean ${cliCommand(`doc ${closest}`)}?`}`,
		);
	}
	const text = fs.readFileSync(path.join(docsDir, `${topic}.md`), "utf8");
	if (json) console.log(JSON.stringify({ ok: true, topic, text }));
	else process.stdout.write(text);
	return 0;
}
