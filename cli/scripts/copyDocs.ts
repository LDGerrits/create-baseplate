import fs from "node:fs";
import path from "node:path";
import { SIDEBAR } from "../../www/src/sidebar.ts";
import { SITE_URL } from "../../www/src/site.ts";

const SOURCE = "../www/src/content/docs";
const OUT = "dist/docs";

// Pages that are only about creating a game stay out of a game's own docs, and a language's page
// goes only to games of that language; `create-baseplate doc` outside a game lists every page.
const LANGUAGES = ["luau", "typescript"];
const ONLY: Record<string, string[]> = {
	why: [],
	"getting-started": [],
	cli: [],
	luau: ["luau"],
	"roblox-ts": ["typescript"],
};

const field = (frontmatter: string, name: string) =>
	new RegExp(`^${name}: (.+)$`, "m")
		.exec(frontmatter)?.[1]
		?.trim()
		.replace(/^"(.*)"$/, "$1");

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const topics = SIDEBAR.flatMap((group) => group.items).map((topic) => {
	const source = fs.readFileSync(path.join(SOURCE, `${topic}.md`), "utf8");
	const match = /^---\n([\s\S]*?)\n---\n/.exec(source);
	if (match === null) throw new Error(`${topic}.md has no frontmatter`);
	const frontmatter = match[1] ?? "";
	const title = field(frontmatter, "title") ?? topic;
	const description = field(frontmatter, "description") ?? "";
	const body = source
		.slice(match[0].length)
		.trim()
		.replace(/\[([^\]]+)\]\(\/([\w-]+)\/(#[^)]*)?\)/g, "$1 (create-baseplate doc $2)");
	fs.writeFileSync(path.join(OUT, `${topic}.md`), `# ${title}\n\n${body}\n`);
	return { topic, title, description, languages: ONLY[topic] ?? LANGUAGES };
});
fs.writeFileSync(
	path.join(OUT, "topics.json"),
	`${JSON.stringify({ url: SITE_URL ?? null, topics }, undefined, "\t")}\n`,
);
console.log(`Copied ${topics.length} docs pages to ${OUT}`);
