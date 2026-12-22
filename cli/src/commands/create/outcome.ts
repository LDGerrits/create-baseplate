export type Git = { state: "off" } | { state: "skipped"; reason: string } | { state: "repo" };

export type Install =
	| { state: "off" }
	| { state: "no-mise" }
	| { state: "failed"; error: string }
	| { state: "installed"; addedToPath?: string };

export type Commit =
	| { state: "no-repo" }
	| { state: "no-lockfile" }
	| { state: "no-identity" }
	| { state: "committed"; checked: boolean }
	| { state: "failed"; error: string };

/** Whether the first commit can be made now, and whether its hook can check it, or why there is none. */
export function firstCommit(
	git: Git,
	install: Install,
	hasLockfile: boolean,
	identity = true,
): { state: "no-repo" | "no-identity" | "no-lockfile" } | { state: "now"; checked: boolean } {
	if (git.state !== "repo") return { state: "no-repo" };
	if (!identity) return { state: "no-identity" };
	const checked = install.state === "installed";
	return checked || hasLockfile ? { state: "now", checked } : { state: "no-lockfile" };
}
