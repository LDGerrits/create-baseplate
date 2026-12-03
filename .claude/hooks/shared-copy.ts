import fs from "node:fs";
import path from "node:path";
import { sourceOf } from "../../scripts/share.ts";

let payload: { cwd?: string; tool_input?: { file_path?: string; notebook_path?: string } } = {};
try {
	payload = JSON.parse(fs.readFileSync(0, "utf8"));
} catch {}

const file = payload.tool_input?.file_path ?? payload.tool_input?.notebook_path;
if (file === undefined) process.exit(0);
const template = path.join(import.meta.dirname, "..", "..", "cli", "template");
const inTemplate = path.relative(template, path.resolve(payload.cwd ?? process.cwd(), file));
if (inTemplate.startsWith("..") || path.isAbsolute(inTemplate)) process.exit(0);
const source = sourceOf(template, inTemplate);
if (source === undefined) process.exit(0);

console.log(
	JSON.stringify({
		hookSpecificOutput: {
			hookEventName: "PreToolUse",
			permissionDecision: "deny",
			permissionDecisionReason: `${file} is a copy of cli/template/${source}, which git ignores and scripts/share.ts overwrites. Edit cli/template/${source} instead; the check and the Stop hook copy it into both bases.`,
		},
	}),
);
