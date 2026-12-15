const root = document.documentElement;
const term = document.getElementById("term") as HTMLElement;
const command = document.getElementById("term-cmd") as HTMLElement;
const commandTyped = command.querySelector("[data-cmdty]") as HTMLElement;
const control = document.getElementById("term-ctl") as HTMLButtonElement;

const COMMAND = "pnpm create baseplate";
interface Option {
	readonly label: string;
}
const LANGUAGES: readonly Option[] = [{ label: "Luau" }, { label: "TypeScript" }];
const SHAPE: readonly (readonly [string, readonly Option[]])[] = [
	["Start from a starter game, or an empty project?", [{ label: "A starter game" }, { label: "An empty project" }]],
	["Will your game have one place, or several?", [{ label: "One place" }, { label: "Several places" }]],
];
const AGENTS = ["Claude Code", "Codex", "Cursor", "GitHub Copilot", "Gemini CLI"];
const PICKED_AGENTS = ["Claude Code", "Codex"];
const installSteps = (lang: "luau" | "ts"): readonly (readonly [string, number])[] => [
	["Trusting the project's mise.toml", 500],
	[
		`Installing the tools (${lang === "ts" ? "Node, pnpm, Rojo, Sloptor, r-engine…" : "Node, Rojo, Wally, StyLua, Selene, luau-lsp, r-engine…"})`,
		1800,
	],
	["Installing the kit's packages", 700],
	...(lang === "ts" ? ([["Installing the packages", 1200]] as const) : []),
	["Generating files and setting up the hooks", 1000],
	["Formatting", 500],
];
const COMMITTED = "Made the first commit; the check passed";
const FRAMES = ["◒", "◐", "◓", "◑"];
const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const language = () => (root.dataset.lang === "ts" ? "ts" : "luau");

let run = 0;
let visible = false;
// With reduced motion the replay waits at its end for Play.
let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;

class Stopped extends Error {}
const sleep = (ms: number, id: number) =>
	new Promise<void>((resolve, reject) => setTimeout(() => (id === run ? resolve() : reject(new Stopped())), ms));
const between = (low: number, high: number) => low + Math.random() * (high - low);

const row = (classes: string, symbol: string, html: string) => {
	const el = document.createElement("div");
	el.className = `cl ${classes}`;
	el.innerHTML = `<span class="s">${symbol}</span><span class="tx">${html}</span>`;
	term.append(el);
	return el;
};
const setText = (el: HTMLElement, html: string) => {
	(el.querySelector(".tx") as HTMLElement).innerHTML = html;
};
const answered = (question: HTMLElement) => {
	question.className = "cl q gap";
	(question.querySelector(".s") as HTMLElement).textContent = "◇";
};
const optionsHtml = (options: readonly Option[], at: number) =>
	options.map((option, i) =>
		i === at
			? `<span class="opt-on">● ${escapeHtml(option.label)}</span>`
			: `<span class="hint">○ ${escapeHtml(option.label)}</span>`,
	);

async function select(id: number, question: string, options: readonly Option[], path: readonly number[]) {
	const q = row("q active gap", "◆", escapeHtml(question));
	const rows = options.map(() => row("a", "│", ""));
	let at = 0;
	const paint = () => {
		optionsHtml(options, at).forEach((html, i) => {
			const r = rows[i];
			if (r) setText(r, html);
		});
	};
	paint();
	await sleep(between(450, 700), id);
	for (const to of path) {
		at = to;
		paint();
		await sleep(between(260, 420), id);
	}
	await sleep(between(180, 320), id);
	for (const r of rows) r.remove();
	answered(q);
	row("a", "│", escapeHtml(options[at]?.label ?? ""));
}

async function confirm(id: number, question: string) {
	const q = row("q active gap", "◆", escapeHtml(question));
	const a = row("a", "│", '<span class="opt-on">● Yes</span> <span class="hint">/ ○ No</span>');
	await sleep(between(420, 640), id);
	a.remove();
	answered(q);
	row("a", "│", "Yes");
}

async function pickAgents(id: number) {
	const q = row("q active gap", "◆", "Which coding agents will you use?");
	const rows = AGENTS.map((agent) =>
		row(
			"a",
			"│",
			PICKED_AGENTS.includes(agent)
				? `<span class="opt-on">◼ ${escapeHtml(agent)}</span>`
				: `<span class="hint">◻ ${escapeHtml(agent)}</span>`,
		),
	);
	await sleep(between(900, 1200), id);
	for (const r of rows) r.remove();
	answered(q);
	row("a", "│", escapeHtml(PICKED_AGENTS.join(", ")));
}

async function spin(id: number, start: string, steps: readonly (readonly [string, number])[], done: string) {
	let text = start;
	const spinner = row("spin gap", FRAMES[0] ?? "", text);
	let frame = 0;
	let dots = 0;
	const turn = setInterval(() => {
		if (id !== run) {
			clearInterval(turn);
			return;
		}
		frame = (frame + 1) % FRAMES.length;
		dots = (dots + 0.125) % 4;
		(spinner.querySelector(".s") as HTMLElement).textContent = FRAMES[frame] ?? "";
		setText(spinner, `${escapeHtml(text)}${".".repeat(Math.floor(dots))}`);
	}, 80);
	try {
		await sleep(900, id);
		for (const [step, ms] of steps) {
			text = step || text;
			await sleep(ms * between(0.85, 1.15), id);
		}
	} finally {
		clearInterval(turn);
	}
	spinner.className = "cl done gap";
	(spinner.querySelector(".s") as HTMLElement).textContent = "◇";
	setText(spinner, escapeHtml(done));
}

async function play() {
	run += 1;
	const id = run;
	term.classList.remove("fade");
	term.innerHTML = "";
	commandTyped.textContent = "";
	command.classList.add("typing");
	try {
		await sleep(500, id);
		for (const char of COMMAND) {
			commandTyped.textContent += char;
			await sleep(char === " " ? between(45, 80) : between(22, 55), id);
		}
		await sleep(between(380, 560), id);
		command.classList.remove("typing");
		await sleep(260, id);
		row("", "┌", "create-baseplate");
		await sleep(220, id);

		const q = row("q active gap", "◆", "What's your game called?");
		const a = row("a", "│", '<span class="ph">my-game</span><span class="tc"></span>');
		await sleep(between(800, 1100), id);
		let name = "";
		for (const char of "my-game") {
			name += char;
			setText(a, `${escapeHtml(name)}<span class="tc"></span>`);
			await sleep(between(35, 80), id);
		}
		await sleep(between(350, 520), id);
		answered(q);
		setText(a, name);

		const lang = language();
		await select(id, "Will you be using Luau or TypeScript?", LANGUAGES, lang === "ts" ? [1] : []);
		for (const [question, options] of SHAPE) await select(id, question, options, []);
		await pickAgents(id);
		await confirm(id, "Should we initialize a Git repository and make the first commit?");

		await sleep(200, id);
		await spin(
			id,
			"Installing the tools and packages with mise",
			installSteps(lang),
			"Installed the tools and packages",
		);
		await sleep(200, id);
		await spin(id, "Making the first commit; its hook runs the game's check", [["", 2400]], COMMITTED);

		await sleep(5200, id);
		term.classList.add("fade");
		await sleep(500, id);
		if (visible && !paused) void play();
	} catch (error) {
		if (!(error instanceof Stopped)) throw error;
	}
}

function finalState() {
	run += 1;
	const lang = language();
	command.classList.remove("typing");
	commandTyped.textContent = COMMAND;
	term.classList.remove("fade");
	term.innerHTML = "";
	row("", "┌", "create-baseplate");
	const answers: readonly (readonly [string, string])[] = [
		["What's your game called?", "my-game"],
		["Will you be using Luau or TypeScript?", lang === "luau" ? "Luau" : "TypeScript"],
		...SHAPE.map(([question, options]) => [question, options[0]?.label ?? ""] as const),
		["Which coding agents will you use?", PICKED_AGENTS.join(", ")],
		["Should we initialize a Git repository and make the first commit?", "Yes"],
	];
	const show = ([question, answer]: readonly [string, string]) => {
		row("q gap", "◇", escapeHtml(question));
		row("a", "│", escapeHtml(answer));
	};
	answers.forEach(show);
	row("done gap", "◇", "Installed the tools and packages");
	row("done gap", "◇", escapeHtml(COMMITTED));
}

const measure = () => {
	term.style.height = "";
	finalState();
	const line = Number.parseFloat(getComputedStyle(term).lineHeight);
	term.style.height = `${term.offsetHeight + Math.ceil(line)}px`;
};
const setControl = () => {
	control.dataset.state = paused ? "paused" : "playing";
	(control.querySelector("span") as HTMLElement).textContent = paused ? "Play" : "Pause";
};

measure();
setControl();
if (!paused) {
	term.innerHTML = "";
	commandTyped.textContent = "";
}
new IntersectionObserver(
	(entries) => {
		for (const entry of entries) {
			const was = visible;
			visible = entry.isIntersecting;
			if (visible && !was && !paused) void play();
			if (!visible && was && !paused) finalState();
		}
	},
	{ threshold: 0.2 },
).observe(term);
control.addEventListener("click", () => {
	paused = !paused;
	setControl();
	if (paused) finalState();
	else void play();
});
let width = innerWidth;
addEventListener("resize", () => {
	if (innerWidth === width) return;
	width = innerWidth;
	measure();
	if (visible && !paused) void play();
});
new MutationObserver(() => {
	measure();
	if (visible && !paused) void play();
}).observe(root, { attributes: true, attributeFilter: ["data-lang"] });

// A module, so its names stay its own.
export {};
