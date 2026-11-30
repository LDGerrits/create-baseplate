import * as p from "@clack/prompts";
import { logger } from "./logger.ts";

/** Progress through a long step: a spinner at a terminal, one line per step otherwise, nothing for --json. */
export interface Progress {
	start(message: string): void;
	message(message: string): void;
	stop(message: string): void;
}

/**
 * A spinner redraws its line many times a second, which a log or an agent reading the output gets as
 * hundreds of copies of each message, so without a terminal each step is one line.
 */
export function progress(json: boolean, terminal = process.stdout.isTTY === true): Progress {
	if (json) return { start() {}, message() {}, stop() {} };
	if (terminal) return p.spinner();
	return { start: logger.info, message: logger.info, stop: logger.info };
}
