import { isNewer } from "../../../template/shared/.baseplate/tooling/lib/updates.ts";

/**
 * The changelog's sections for the versions after `from`, up to and including `to`, newest first, without
 * the commit each entry names. Undefined when it has none.
 */
export function changesSince(changelog: string, from: string, to: string): string | undefined {
	const sections = changelog.split(/^(?=## )/m).filter((section) => {
		const version = /^## (\S+)/.exec(section)?.[1];
		return version !== undefined && isNewer(version, from) && !isNewer(version, to);
	});
	if (sections.length === 0) return undefined;
	return sections
		.join("")
		.replace(/^- [0-9a-f]{7,40}: /gm, "- ")
		.trim();
}
