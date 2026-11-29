#!/usr/bin/env node
import { createRequire } from "node:module";
import { DOCS_DIR } from "./base/template.ts";
import { adopt, runAdopt } from "./commands/adopt/adopt-command.ts";
import { runCreate } from "./commands/create/create-command.ts";
import { runDoc } from "./commands/doc/doc-command.ts";
import { isGame, runSync } from "./commands/sync/sync-command.ts";

const { version } = createRequire(import.meta.url)("../package.json") as { version: string };
const keepToolingTests = process.env.BASEPLATE_TOOLING_TESTS === "1";

if (process.argv[2] === "sync" && isGame(process.cwd())) {
	process.exit(runSync(process.cwd(), version, process.argv.includes("--check"), keepToolingTests));
}
if (process.argv[2] === "doc") process.exit(runDoc(DOCS_DIR, process.argv.slice(3)));
if (process.argv[2] === "adopt") process.exit(await runAdopt(version, process.argv.slice(3)));
const handoff = await runCreate(version, keepToolingTests);
if (handoff !== undefined) process.exit(await adopt(version, handoff));
