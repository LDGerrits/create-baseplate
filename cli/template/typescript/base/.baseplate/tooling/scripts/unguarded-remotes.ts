import path from "node:path";
import { typescriptCode } from "../lib/code.ts";

const TRUSTS = /\/\/\s*trusts-client:\s*\S/;

export function unguardedRemotes(sources: Map<string, string>): string[] {
	const errors: string[] = [];
	for (const [file, text] of sources) {
		const code = typescriptCode(text);
		for (const taken of code.matchAll(/\bOnServer(?:Event|Invoke)\b/g)) {
			const line = code.slice(0, taken.index).split("\n").length;
			errors.push(
				`${file}:${line}: ${taken[0]} takes what clients send with no type check or middleware. Declare the remote with Flamework's Networking.createEvent or Networking.createFunction, in a module both sides import, and connect to it.`,
			);
		}
		for (const call of code.matchAll(/(\w+|\))\s*\.\s*createServer\s*\(/g)) {
			const inline = call[1] === ")";
			const network = inline ? "Networking.createEvent<…>()" : (call[1] ?? "");
			const open = (call.index ?? 0) + call[0].length - 1;
			const config = text.slice(open, closing(text, open) + 1);
			const lineBefore = text.slice(0, call.index).split("\n").at(-2) ?? "";
			if (TRUSTS.test(config) || TRUSTS.test(lineBefore)) continue;

			const definition = inline
				? created(file, code.slice(0, call.index), "")
				: findNetwork(sources, file, text, network);
			const remotes = definition && clientToServer(sources.get(definition.file) ?? "", definition.type);
			if (definition === undefined || remotes === undefined) {
				errors.push(
					`${file}: can't read which remotes ${network}.createServer takes from clients, so the check can't tell which need middleware. Create it as \`export const ShopNetwork = Networking.createEvent<ClientToServer, ServerToClient>()\` (or createFunction) in a shared module, with every remote in that file's ClientToServer interface, and import it by name.`,
				);
				continue;
			}
			if (/\brateLimit\s*\(\s*(?:0+(?:\.0*)?|\.0+)\s*[,)]/.test(config)) {
				errors.push(
					`${file}: ${network}.createServer rate-limits a remote to once in 0 seconds, which is no limit. Give rateLimit an interval that fits the action.`,
				);
			}
			const guarded = new Set(middlewareKeys(config));
			for (const remote of remotes) {
				if (guarded.has(remote) || trustedHandler(text, remote)) continue;
				errors.push(
					`${file}: ${network}.createServer takes "${remote}" from clients (${definition.file}) with no middleware, so a client can send it as often as it likes. Give it middleware that rate-limits it, \`middleware: { ${remote}: [<a rate limiter>] }\` (a \`Networking.EventMiddleware\` that drops a player's calls that come too soon after the last), and validate the request in the service; or, if any client may send it freely, put \`// trusts-client: <why>\` on the line above its handler.`,
				);
			}
		}
	}
	return errors;
}

function closing(text: string, open: number): number {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		const char = text[i];
		if (char === '"' || char === "'" || char === "`") {
			for (i++; i < text.length && text[i] !== char; i++) if (text[i] === "\\") i++;
		} else if (char === "/" && text[i + 1] === "/") {
			i = text.indexOf("\n", i) === -1 ? text.length : text.indexOf("\n", i);
		} else if (char === "/" && text[i + 1] === "*") {
			i = text.indexOf("*/", i) === -1 ? text.length : text.indexOf("*/", i) + 1;
		} else if (char === "(" || char === "{" || char === "[") {
			depth++;
		} else if (char === ")" || char === "}" || char === "]") {
			depth--;
			if (depth === 0) return i;
		}
	}
	return text.length - 1;
}

function flatten(text: string): string {
	let flat = typescriptCode(text);
	for (let previous = ""; previous !== flat; ) {
		previous = flat;
		flat = flat
			.replace(/\([^()]*\)/g, "()")
			.replace(/\{[^{}]*\}/g, "{}")
			.replace(/\[[^[\]]*\]/g, "[]");
	}
	return flat;
}

function middlewareKeys(config: string): string[] {
	const start = /\bmiddleware\s*:\s*\{/.exec(config);
	if (start === null) return [];
	const open = start.index + start[0].length - 1;
	const raw = typescriptCode(config.slice(open + 1, closing(config, open)));
	const body = flatten(raw.replace(/\[\s*\]|\{\s*\}/g, "EMPTY"));
	return body
		.split(",")
		.filter((entry) => !/:\s*EMPTY\s*$/.test(entry))
		.flatMap((entry) => /^\s*["']?(\w+)/.exec(entry)?.[1] ?? []);
}

function findNetwork(sources: Map<string, string>, file: string, text: string, network: string) {
	const candidates = [{ file, name: network }];
	for (const [, names, specifier] of text.matchAll(
		/^\s*import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/gm,
	)) {
		if (specifier === undefined || !specifier.startsWith(".")) continue;
		const imported = names
			?.split(",")
			.map((name) => name.trim().split(/\s+as\s+/))
			.find((parts) => parts.at(-1) === network)?.[0];
		if (imported === undefined) continue;
		const base = path.posix.join(path.posix.dirname(file), specifier);
		for (const at of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`])
			candidates.push({ file: at, name: imported });
	}
	for (const candidate of candidates) {
		const definition = created(candidate.file, sources.get(candidate.file) ?? "", `\\b${candidate.name}\\s*=\\s*`);
		if (definition !== undefined) return definition;
	}
	return undefined;
}

/** The last network `text` creates after `before`, and where its first type argument, what clients send, starts. */
function created(file: string, text: string, before: string) {
	const last = [
		...text.matchAll(new RegExp(`${before}Networking\\s*\\.\\s*create(?:Event|Function)\\s*<\\s*`, "g")),
	].at(-1);
	return last && { file, type: last.index + last[0].length };
}

/** The remotes the type at `type` lists itself, or undefined when it takes some from another type. */
function clientToServer(text: string, type: number): string[] | undefined {
	const name = /^\w+(?=\s*[,>])/.exec(text.slice(type))?.[0];
	const start =
		name === undefined
			? undefined
			: new RegExp(`\\b(?:interface\\s+${name}\\s*|type\\s+${name}\\s*=\\s*)\\{`).exec(text);
	const open = start ? start.index + start[0].length - 1 : type;
	const end = closing(text, open);
	if (text[open] !== "{" || /^\s*&/.test(text.slice(end + 1))) return undefined;
	const body = flatten(text.slice(open + 1, end));
	return body
		.split(/[;,\n]/)
		.flatMap((member) => /^\s*(?:readonly\s+)?["']?(\w+)["']?\??\s*[(<:]/.exec(member)?.[1] ?? []);
}

function trustedHandler(text: string, remote: string): boolean {
	const lines = text.split("\n");
	const handler = new RegExp(`\\.${remote}\\s*\\.\\s*(?:connect|setCallback)\\s*\\(`);
	// Reflex's broadcaster starts a player once; a client asking again changes nothing.
	const startsBroadcast = new RegExp(
		`\\.${remote}\\s*\\.\\s*connect\\s*\\(\\s*\\(?\\s*(\\w+)\\s*\\)?\\s*=>\\s*\\w+\\.start\\(\\s*\\1\\s*\\)\\s*\\)`,
	);
	return lines.some(
		(line, i) =>
			(handler.test(line) && i > 0 && TRUSTS.test(lines[i - 1] ?? "")) ||
			(startsBroadcast.test(line) && /\bcreateBroadcaster\b/.test(text)),
	);
}
