/** A word as a shell takes it: as it is where it can be, else quoted, in double quotes on Windows, which cmd and PowerShell both read. */
export function shellWord(word: string, platform = process.platform): string {
	// A backslash is a separator on Windows and an escape everywhere else.
	if ((platform === "win32" ? /^[\w@%+=:,./\\-]+$/ : /^[\w@%+=:,./-]+$/).test(word)) return word;
	return platform === "win32" ? `"${word.replaceAll('"', '\\"')}"` : `'${word.replaceAll("'", "'\\''")}'`;
}

/**
 * The command that runs this create-baseplate with `rest` (`adopt my-game`), as it was run: from npm by
 * `npx`, or `pnpm dlx`, at `version` when one is given; a build npm didn't install, such as a checkout's,
 * by its path.
 */
export function cliCommand(
	rest: string,
	version?: string,
	cli = process.argv[1] ?? "",
	agent = process.env.npm_config_user_agent ?? "",
): string {
	if (!/[/\\]node_modules[/\\]/.test(cli)) return `node ${shellWord(cli)} ${rest}`;
	const name = version === undefined ? "create-baseplate" : `create-baseplate@${version}`;
	return `${agent.startsWith("pnpm") ? "pnpm dlx" : "npx"} ${name} ${rest}`;
}
