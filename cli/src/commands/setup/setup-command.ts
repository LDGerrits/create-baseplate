import fs from "node:fs";
import path from "node:path";
import { whenStopped } from "../../base/interrupt.ts";
import { logger } from "../../base/logger.ts";
import { progress } from "../../base/progress.ts";
import { isLanguage } from "../../domain/add-ons/language.ts";
import { commitAll, hasGitIdentity, hasNoCommits, isTracked } from "../../domain/game/git.ts";
import { installDependencies } from "../../domain/game/install-dependencies.ts";
import { findMise, miseInstallCommand } from "../../domain/game/mise.ts";
import { offerMise } from "../../domain/game/offer-mise.ts";
import { readOrigin } from "../../domain/game/origin.ts";
import { playCommand } from "../../domain/game/play-command.ts";
import { hasUnlockedTools } from "../../domain/kit/project-files.ts";
import { PLACES } from "../../domain/places/place-steps.ts";

export const SETUP_HELP = `Usage: create-baseplate setup

Run in a game whose tools aren't installed: one created without mise or with --no-install, one whose
install failed, or a fresh clone, of a game create-baseplate made or a project it was added to. Offers
to install mise if it's missing, installs the tools and packages, and makes the first commit if a game
create-baseplate made has none. Safe to rerun.`;

export async function runSetup(dir: string): Promise<number> {
	const fail = (message: string) => {
		logger.error(`✗ ${message}`);
		return 1;
	};
	const origin = readOrigin(dir);
	if (origin === undefined || !isLanguage(origin.language))
		return fail("No game here: run setup in the top folder of a game create-baseplate made or adopted.");
	const adopted = origin.adopted !== undefined;

	let mise = findMise();
	if (!mise.found && process.stdin.isTTY && process.stdout.isTTY) mise = await offerMise(dir);
	if (!mise.found)
		return fail(
			`mise isn't installed. Install it with \`${miseInstallCommand()}\` (https://mise.jdx.dev/getting-started.html), then run setup again.`,
		);

	whenStopped(() => fail("Stopped before it was done. Run setup again to finish."));
	const read = (file: string) => {
		const at = path.join(dir, file);
		return fs.existsSync(at) ? fs.readFileSync(at, "utf8") : "";
	};
	const spinner = progress(false);
	spinner.start("Installing the tools and packages with mise");
	const error = await installDependencies(
		dir,
		hasUnlockedTools(read("mise.toml"), read("mise.lock")),
		origin.language,
		(step) => spinner.message(step),
		isTracked(dir, "mise.toml"),
		adopted,
	);
	spinner.stop(error === undefined ? "Installed the tools and packages" : "Install failed");
	if (error !== undefined) return fail(`${error}\nFix it, then run setup again.`);

	// Adopting a project leaves what to commit to its owner, who has work of their own in it.
	const commits = !adopted && hasNoCommits(dir);
	if (commits) {
		if (!hasGitIdentity(dir))
			return fail(
				'Everything is installed, but git doesn\'t know who you are, so nothing is committed. Run\n  git config --global user.name "Your Name"\n  git config --global user.email you@example.com\nthen run setup again.',
			);
		const commit = progress(false);
		commit.start("Making the first commit; its hook runs the game's check");
		const failed = await commitAll(dir, "Initial commit from create-baseplate");
		commit.stop(failed === undefined ? "Made the first commit; the check passed" : "The first commit failed");
		if (failed !== undefined) return fail(`${failed}\nFix what it reports, then run setup again.`);
	}

	if (mise.addedToPath !== undefined)
		logger.warn(
			`mise is in ${mise.addedToPath}, which isn't on your PATH yet: add it (https://mise.jdx.dev/getting-started.html), then open a new terminal.`,
		);
	if (adopted) {
		logger.success("Ready. Check it with: mise run check.");
		return 0;
	}
	const place = origin.addOns.places === "multi" ? (PLACES[0] ?? "") : "";
	const unchecked = commits ? "" : "Check it with: mise run check. ";
	const dev = place === "" ? "mise run dev" : `mise run dev ${place}`;
	logger.success(`Ready. ${unchecked}Play it with: ${playCommand(place)}, or in Studio with: ${dev}`);
	return 0;
}
