export type Status = "ok" | "warn" | "fail";

/** One thing doctor looked at, and, when it isn't fine, the command or step that fixes it. */
export interface Check {
	id: string;
	status: Status;
	message: string;
	fix?: string;
}

export const ok = (id: string, message: string): Check => ({ id, status: "ok", message });
export const warn = (id: string, message: string, fix: string): Check => ({ id, status: "warn", message, fix });
export const fail = (id: string, message: string, fix: string): Check => ({ id, status: "fail", message, fix });

/** Only a failure fails the run; a warning is something that limits what works, not what stops it. */
export const passed = (checks: readonly Check[]) => checks.every((check) => check.status !== "fail");
