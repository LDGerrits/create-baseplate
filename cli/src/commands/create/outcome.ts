import type { Rendered } from "../../domain/game/render.ts";

export type Git = { state: "off" } | { state: "skipped"; reason: string } | { state: "repo" };

export type Install =
	| { state: "off" }
	| { state: "no-mise" }
	| { state: "failed"; error: string }
	| { state: "installed"; addedToPath?: string };

export type Commit =
	| { state: "no-repo" }
	| { state: "waiting"; unlocked: string[] }
	| { state: "no-identity" }
	| { state: "committed"; checked: boolean }
	| { state: "failed"; error: string };

export function firstCommit(
	git: Git,
	install: Install,
	stale: Rendered["stale"],
	identity = true,
):
	| { state: "no-repo" }
	| { state: "no-identity" }
	| { state: "waiting"; unlocked: string[] }
	| { state: "now"; checked: boolean } {
	if (git.state !== "repo") return { state: "no-repo" };
	if (!identity) return { state: "no-identity" };
	const installed = install.state === "installed";
	const unlocked = installed
		? []
		: [
				...(stale.tools ? ["mise.lock doesn't record the tools until `mise lock`"] : []),
				...(stale.packages ? ["pnpm-lock.yaml doesn't list the packages until `pnpm install`"] : []),
				...(stale.wally ? ["wally.lock doesn't list the packages until `mise run install`"] : []),
			];
	return unlocked.length > 0 ? { state: "waiting", unlocked } : { state: "now", checked: installed };
}
