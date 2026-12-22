import { spawn } from "../lib/spawn.ts";

type Stream = "stdout" | "stderr";

/** What a command printed, as it came, and its exit status: undefined when it couldn't start. */
export function outputOf(
	command: string,
	args: string[],
	streams: Stream[] = ["stdout", "stderr"],
): Promise<{ status: number | null | undefined; text: string }> {
	return new Promise((resolve) => {
		const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
		let text = "";
		for (const stream of ["stdout", "stderr"] as const) {
			child[stream].setEncoding("utf8").on("data", (chunk: string) => {
				if (streams.includes(stream)) text += chunk;
			});
		}
		child.on("error", () => resolve({ status: undefined, text: "" }));
		child.on("close", (status) => resolve({ status, text }));
	});
}
