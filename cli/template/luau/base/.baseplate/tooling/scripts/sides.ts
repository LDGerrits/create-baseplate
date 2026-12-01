// The check that keeps one side's Roblox APIs (side-apis.ts) out of the other side's folder: the type
// checker can't tell, so `Players.LocalPlayer` in server/ analyzes cleanly and is nil at runtime, and
// `DataStoreService` in client/ throws or is a design error. check-sources.ts runs `sideErrors` on
// every file under a side folder.
import type { Side } from "../hooks/game.ts";
import { luauCode } from "./code.ts";
import {
	CLIENT_ONLY_MEMBERS,
	CLIENT_ONLY_SERVICES,
	NEXT,
	SERVER_ONLY_HTTP,
	SERVER_ONLY_MEMBERS,
	SERVER_ONLY_SERVICES,
	WHERE,
	type Works,
} from "./side-apis.ts";

const message = (name: string, works: Works, side: Side) =>
	side === "shared"
		? `${name} ${WHERE[works]}, and shared/ runs on both sides: ${NEXT[works]}. If the call is guarded by RunService:IsServer()/IsClient(), add \`-- guarded: <why>\` to its line.`
		: `${name} ${WHERE[works]}: ${NEXT[works]}.`;

interface Pattern {
	pattern: RegExp;
	name: string;
	works: Works;
}

const services = (list: string[], works: Works): Pattern[] =>
	list.map((name) => ({
		pattern: new RegExp(
			`\\bGetService\\s*\\(?\\s*["']${name}["']|\\bgame\\s*\\.\\s*${name}\\b|\\bgame\\s*\\[\\s*["']${name}["']\\s*\\]`,
		),
		name,
		works,
	}));
const members = (list: string[], works: Works): Pattern[] =>
	list.map((name) => ({ pattern: new RegExp(`[.:]\\s*${name}\\b`), name, works }));

const CLIENT_ONLY: Pattern[] = [...services(CLIENT_ONLY_SERVICES, "client"), ...members(CLIENT_ONLY_MEMBERS, "client")];
const SERVER_ONLY: Pattern[] = [
	...services(SERVER_ONLY_SERVICES, "server"),
	...members(SERVER_ONLY_MEMBERS, "server"),
	...SERVER_ONLY_HTTP.map((name) => ({
		pattern: new RegExp(`\\bHttpService\\s*:\\s*${name}\\b`),
		name: `HttpService:${name}`,
		works: "server" as const,
	})),
];

export function sideErrors(file: string, side: Side, source: string): string[] {
	const patterns = side === "server" ? CLIENT_ONLY : side === "client" ? SERVER_ONLY : [...CLIENT_ONLY, ...SERVER_ONLY];
	const raw = source.split("\n");
	const errors: string[] = [];
	luauCode(source)
		.split("\n")
		.forEach((line, index) => {
			if (/--\s*guarded:\s*\S/.test(raw[index] ?? "")) return;
			for (const { pattern, name, works } of patterns) {
				if (pattern.test(line)) errors.push(`${file}:${index + 1}: ${message(name, works, side)}`);
			}
		});
	return errors;
}
