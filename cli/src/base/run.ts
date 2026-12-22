import spawn from "cross-spawn";
import { endWithCli } from "./interrupt.ts";

/** cross-spawn quotes the arguments and finds `.cmd` shims on Windows, which no shell does safely. */
export function capture(command: string, args: string[], dir: string): Promise<{ ok: boolean; output: string }> {
	return new Promise((resolve) => {
		const child = spawn(command, args, { cwd: dir });
		endWithCli(child);
		let output = "";
		child.stdout?.on("data", (chunk: Buffer) => (output += chunk.toString()));
		child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
		child.on("error", (error) => resolve({ ok: false, output: error.message }));
		child.on("close", (code) => resolve({ ok: code === 0, output }));
	});
}

/** What the command said when it failed. */
export async function run(command: string, args: string[], dir: string): Promise<string | undefined> {
	const { ok, output } = await capture(command, args, dir);
	return ok ? undefined : output.trim();
}

export function runShown(command: string, args: string[], dir: string): { status: number; error?: string } {
	const result = spawn.sync(command, args, { cwd: dir, stdio: "inherit" });
	if (result.error) return { status: 1, error: result.error.message };
	return { status: result.status ?? 1 };
}
