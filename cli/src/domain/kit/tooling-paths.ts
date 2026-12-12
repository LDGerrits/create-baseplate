import type { Files } from "../agent-files/agent-files.ts";
import { withPathEntries } from "./mise-file.ts";

const GROUP_FILE = /^\.baseplate\/tooling\/packages\/([^/]+)\/package\.json$/;

export const groupsOf = (files: Files): string[] =>
	Object.keys(files).flatMap((file) => GROUP_FILE.exec(file)?.[1] ?? []);

export const groupBin = (group: string) => `{{config_root}}/.baseplate/tooling/packages/${group}/node_modules/.bin`;

export const withGroupPaths = (mise: string, groups: string[]): string | undefined =>
	withPathEntries(mise, groups.map(groupBin));
