import type { ChildProcess } from "node:child_process";
import spawn from "cross-spawn";

const SIGNALS = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 } as const;
const running = new Set<ChildProcess>();
let say: (() => void) | undefined;

/** What to print when the CLI is stopped while a command it started runs: what is there, and how to finish it. */
export const whenStopped = (print: () => void) => {
	say = print;
};

function stop(child: ChildProcess) {
	// On Windows a signal ends only the command, not what the command started.
	if (process.platform === "win32") spawn.sync("taskkill", ["/pid", String(child.pid), "/t", "/f"]);
	else child.kill("SIGINT");
}

// clack's spinner turns a Ctrl-C into process.exit(0), which only an exit listener sees.
function onExit() {
	if (running.size === 0) return;
	for (const child of running) stop(child);
	process.exitCode ||= SIGNALS.SIGINT;
	say?.();
}

let listening = false;
function listen() {
	if (listening) return;
	listening = true;
	for (const [signal, code] of Object.entries(SIGNALS)) process.on(signal, () => process.exit(code));
}

/** Ends `child` with the CLI, which would otherwise leave it installing in the background. */
export function endWithCli(child: ChildProcess) {
	running.add(child);
	for (const event of ["error", "close"]) child.on(event, () => running.delete(child));
	listen();
	// Again for each child, to come after the listener of the spinner that is shown, which clears its line.
	process.off("exit", onExit);
	process.on("exit", onExit);
}
