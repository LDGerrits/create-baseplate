import * as p from "@clack/prompts";
import { findMise, installMise, miseInstallCommand } from "./mise.ts";

export async function offerMise(dir: string): Promise<ReturnType<typeof findMise>> {
	const answer = await p.confirm({
		message: `The game's tools install with mise, which isn't installed. Install it now? (${miseInstallCommand()})`,
	});
	if (p.isCancel(answer) || !answer) return { found: false };
	const spinner = p.spinner();
	spinner.start("Installing mise");
	const error = await installMise(dir);
	spinner.stop(error === undefined ? "Installed mise" : "Installing mise failed");
	if (error !== undefined) {
		p.log.warn(error);
		return { found: false };
	}
	const mise = findMise();
	if (!mise.found)
		p.log.warn("The installer finished, but mise isn't where it puts it: https://mise.jdx.dev/getting-started.html");
	return mise;
}
