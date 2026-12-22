import spawn from "cross-spawn";
import { endWithCli } from "./interrupt.ts";

/** cross-spawn quotes the arguments and finds `.cmd` shims on Windows, which no shell does safely. */
export function run(command: string, args: string[], dir: string): Promise<string | undefined> {
	return new Promise((resolve) => {
		const child = spawn(command, args, { cwd: dir });
		endWithCli(child);
		let output = "";
		child.stdout?.on("data", (chunk: Buffer) => (output += chunk.toString()));
		child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
		child.on("error", (error) => resolve(error.message));
		child.on("close", (code) => resolve(code === 0 ? undefined : output.trim()));
	});
}

export function runShown(command: string, args: string[], dir: string): { status: number; error?: string } {
	const result = spawn.sync(command, args, { cwd: dir, stdio: "inherit" });
	if (result.error) return { status: 1, error: result.error.message };
	return { status: result.status ?? 1 };
}
