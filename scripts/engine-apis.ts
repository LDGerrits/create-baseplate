import fs from "node:fs";
import path from "node:path";
import { download } from "../cli/template/shared/.baseplate/tooling/lib/download.ts";

// Writes the engine APIs that a game's check refuses, from what Roblox publishes with each Studio release.

const LIST = path.resolve(import.meta.dirname, "../cli/template/shared/.baseplate/tooling/lib/engine-apis.ts");
const LINE = 120;
const VERSION = "https://clientsettingscdn.roblox.com/v2/client-version/WindowsStudio64";
const DOCS = "https://raw.githubusercontent.com/Roblox/creator-docs/main/content/en-us/reference/engine/classes";

export interface Member {
	Name: string;
	MemberType: string;
	Security: string | { Read: string; Write: string };
	Tags?: unknown[];
}
export interface EngineClass {
	Name: string;
	Members: Member[];
	Tags?: unknown[];
}

const tagged = (of: { Tags?: unknown[] }, tag: string) => of.Tags?.includes(tag) === true;

/** The properties a game's script may read and not set, by class. */
export function readOnly(classes: EngineClass[]): Map<string, string[]> {
	const found = classes.map(({ Name, Members }): [string, string[]] => [
		Name,
		Members.filter((member) => {
			if (member.MemberType !== "Property" || tagged(member, "NotScriptable")) return false;
			const { Security } = member;
			const { Read, Write } = typeof Security === "string" ? { Read: Security, Write: Security } : Security;
			return Read === "None" && (Write !== "None" || tagged(member, "ReadOnly"));
		}).map((member) => member.Name),
	]);
	return new Map(found.filter(([, members]) => members.length > 0));
}

export const deprecated = (classes: EngineClass[]): string[] =>
	classes.filter((of) => tagged(of, "Deprecated") && !tagged(of, "NotCreatable")).map((of) => of.Name);

/** What a class's page in Roblox's docs says to use instead, when it names something that isn't deprecated too. */
export function replacement(page: string, old: readonly string[]): string {
	const message = /^deprecation_message:(.*(?:\n(?:[ \t].*)?)*)/m.exec(page)?.[1] ?? "";
	const named = [...message.matchAll(/`(?:Class|Library)\.([\w.]+)/g)].map(([, name = ""]) => name);
	return named.find((name) => !old.includes(name)) ?? "";
}

async function fetched(url: string): Promise<Response> {
	const response = await download(url);
	if (!response.ok) throw new Error(`${url}: ${response.status}`);
	return response;
}

async function write() {
	const { version, clientVersionUpload } = (await (await fetched(VERSION)).json()) as Record<string, string>;
	const dump = await fetched(`https://setup.rbxcdn.com/${clientVersionUpload}-API-Dump.json`);
	const classes = ((await dump.json()) as { Classes: EngineClass[] }).Classes.sort((a, b) =>
		a.Name < b.Name ? -1 : 1,
	);
	const old = deprecated(classes);
	const uses = await Promise.all(
		old.map(async (name) => {
			const page = await download(`${DOCS}/${name}.yaml`);
			if (!page.ok && page.status !== 404) throw new Error(`${name}'s page: ${page.status}`);
			return [name, page.ok ? replacement(await page.text(), old) : ""] as const;
		}),
	);
	const lines = (entries: Iterable<readonly [string, string]>) =>
		[...entries]
			.map(([name, value]) => {
				// Biome's own line break, so that a check leaves the file as it is.
				const text = `${JSON.stringify(value)},\n`;
				return `\t${name}:${name.length + text.length + 2 > LINE ? "\n\t\t" : " "}${text}`;
			})
			.join("");
	fs.writeFileSync(
		LIST,
		`// Written from the list of APIs that Roblox publishes with each Studio release. Don't edit it.

export const ENGINE_VERSION = ${JSON.stringify(version)};

/** Deprecated classes a script can still create, and what Roblox's docs say to use instead. */
export const DEPRECATED_CLASSES: Record<string, string> = {
${lines(uses)}};

/** Properties a script can read and not set, by class. */
export const READ_ONLY_PROPERTIES: Record<string, string> = {
${lines([...readOnly(classes)].map(([name, members]) => [name, members.join(" ")] as const))}};
`,
	);
	console.log(`${path.relative(process.cwd(), LIST)}: Studio ${version}`);
}

if (import.meta.main) await write();
