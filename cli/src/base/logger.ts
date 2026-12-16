import pc from "picocolors";

let toStderr = false;
export const logToStderr = () => {
	toStderr = true;
};
const write = (text: string) => (toStderr ? process.stderr : process.stdout).write(`${text}\n`);

export const logger = {
	info: (text: string) => write(text),
	success: (text: string) => write(pc.green(text)),
	warn: (text: string) => write(pc.yellow(text)),
	error: (text: string) => process.stderr.write(`${pc.red(text)}\n`),
};

/** Commander starts its messages with "error: ", which the JSON's key already says. */
export const printJsonError = (message: string) =>
	console.log(JSON.stringify({ ok: false, error: message.replace(/^error: /, "") }));
