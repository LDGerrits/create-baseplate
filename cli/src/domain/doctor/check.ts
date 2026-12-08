export type Status = "ok" | "warn" | "fail";

export interface Check {
	id: string;
	status: Status;
	message: string;
	fix?: string;
}

export const ok = (id: string, message: string): Check => ({ id, status: "ok", message });
export const warn = (id: string, message: string, fix: string): Check => ({ id, status: "warn", message, fix });
export const fail = (id: string, message: string, fix: string): Check => ({ id, status: "fail", message, fix });

export const passed = (checks: readonly Check[]) => checks.every((check) => check.status !== "fail");
