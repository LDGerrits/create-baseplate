/**
 * For a step the check starts early (`warm`): resolves once the steps it needs have passed, and ends the
 * process when one failed.
 */
export const released = () =>
	new Promise<void>((resolve) => {
		process.stdin.once("data", () => {
			process.stdin.destroy();
			resolve();
		});
		process.stdin.once("end", () => process.exit(0));
	});
