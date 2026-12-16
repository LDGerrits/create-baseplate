import { type Frame, SESSIONS, type Session, START } from "./sessions.ts";

const TYPE_AT = 0.5;
const PER_CHAR = 0.034;
const SPEED = 26;
const GAP = 1.0;
const FRAME_GAP = 1.8;
const HOLD = 4.2;
// A wait of minutes between two steps plays ten times faster past its first minute.
const LONG = 60;
const FAST = 10;
const span = (gap: number) => (Math.min(gap, LONG) + Math.max(0, gap - LONG) / FAST) / SPEED;
const EASE = "cubic-bezier(0.22, 0.61, 0.36, 1)";

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const mmss = (seconds: number) => {
	const s = Math.round(seconds);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

interface Timed {
	readonly session: Session;
	readonly typed: number;
	readonly steps: readonly number[];
	readonly total: number;
	readonly keys: readonly (readonly [number, number])[];
}

const timed: Timed[] = SESSIONS.map((session) => {
	const typed = TYPE_AT + session.task.length * PER_CHAR + 0.6;
	const steps: number[] = [];
	let previous = typed;
	let ideal = typed;
	let clock = 0;
	for (const step of session.steps) {
		ideal += span(step.t - clock);
		clock = step.t;
		previous = Math.max(ideal, previous + (step.frame ? FRAME_GAP : GAP));
		steps.push(previous);
	}
	const keys: [number, number][] = [
		[typed, 0],
		...session.steps.map((step, i): [number, number] => [steps[i] ?? 0, step.t]),
	];
	return { session, typed, steps, total: previous + HOLD, keys };
});

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const tabs = byId("tabs");
const left = byId("left");
const screen = byId("screen");
const tag = byId("tag");
const control = byId<HTMLButtonElement>("ctl");

for (const { session } of timed) {
	tabs.insertAdjacentHTML(
		"beforeend",
		`<button class="tab" role="tab" id="tab-${session.id}" aria-controls="sess-${session.id}" aria-selected="false" tabindex="-1"><span>${escapeHtml(session.id)}</span><span class="dur"><span class="vh">took </span>${mmss(session.duration)}</span><span class="bar" aria-hidden="true"><i></i></span></button>`,
	);
	const steps = session.steps
		.map(
			(step) =>
				`<li class="step ${step.kind ?? ""}"><span class="at">${mmss(step.t)}</span><span class="mk" aria-hidden="true"></span><span class="txt">${escapeHtml(step.text)}${step.checkDuration ? ` <span class="n">· ${escapeHtml(step.checkDuration)}</span>` : ""}${step.error ? `<span class="err"><span><code>${escapeHtml(step.error)}</code></span></span>` : ""}</span></li>`,
		)
		.join("");
	left.insertAdjacentHTML(
		"beforeend",
		`<div class="sess" id="sess-${session.id}" role="tabpanel" aria-labelledby="tab-${session.id}"><p class="task"><span class="vh">${escapeHtml(session.task)}</span><span class="ty" aria-hidden="true"></span><span class="caret" aria-hidden="true"></span><span class="rest" aria-hidden="true"></span></p><ol class="steps">${steps}</ol></div>`,
	);
}
const tabEls = [...tabs.children] as HTMLElement[];
const sessionEls = [...left.children] as HTMLElement[];
const barOf = (i: number) => tabEls[i]?.querySelector(".bar i") as HTMLElement;

const frameEls = new Map<string, HTMLImageElement>();
const frameEl = (frame: Frame) => {
	let img = frameEls.get(frame.src);
	if (img === undefined) {
		img = screen.querySelector<HTMLImageElement>(`img[src="${frame.src}"]`) ?? document.createElement("img");
		img.className = "frame";
		img.src = frame.src;
		img.alt = frame.alt;
		img.decoding = "async";
		if (img.parentElement === null) screen.insertBefore(img, tag);
		frameEls.set(frame.src, img);
	}
	return img;
};
frameEl(START);
for (const session of SESSIONS) for (const step of session.steps) if (step.frame) frameEl(step.frame);

let shownFrame: Frame | undefined;
const showFrame = (frame: Frame) => {
	if (shownFrame === frame) return;
	shownFrame = frame;
	for (const [src, img] of frameEls) {
		const on = src === frame.src;
		img.classList.toggle("on", on);
		img.setAttribute("aria-hidden", String(!on));
	}
	tag.textContent = frame.tag;
};
const frameAt = (t: Timed, p: number) => {
	let frame = START;
	t.session.steps.forEach((step, j) => {
		if (step.frame && p >= (t.steps[j] ?? 0)) frame = step.frame;
	});
	return frame;
};

let index = 0;
let position = 0;
let userPaused = false;
let seen = false;
let last = 0;

const clockAt = (t: Timed, p: number) => {
	if (p <= t.typed) return 0;
	for (let i = 1; i < t.keys.length; i++) {
		const [p0, t0] = t.keys[i - 1] ?? [0, 0];
		const [p1, t1] = t.keys[i] ?? [0, 0];
		if (p <= p1) return t0 + ((p - p0) / (p1 - p0)) * (t1 - t0);
	}
	const [p0, t0] = t.keys[t.keys.length - 1] ?? [0, 0];
	return Math.min(t.session.duration, t0 + (p - p0) * SPEED);
};

// The list keeps its newest step in view, as a terminal does, the oldest going up under a fade.
const scrolledTo = new WeakMap<HTMLElement, number>();

const draw = (i: number, p: number) => {
	const t = timed[i];
	const el = sessionEls[i];
	if (!t || !el) return;
	const task = t.session.task;
	const typedChars = Math.max(0, Math.min(task.length, Math.floor((p - TYPE_AT) / PER_CHAR)));
	(el.querySelector(".ty") as HTMLElement).textContent = task.slice(0, typedChars);
	(el.querySelector(".rest") as HTMLElement).textContent = task.slice(typedChars);
	el.classList.toggle("typing", p > 0.15 && p < t.typed);
	const next = t.steps.findIndex((at) => p < at);
	el.querySelectorAll(".step").forEach((row, j) => {
		const at = t.steps[j] ?? 0;
		const recorded = t.session.steps[j]?.t ?? 0;
		row.classList.toggle("in", p >= at);
		row.classList.toggle("next", j === next && p >= t.typed);
		(row.querySelector(".at") as HTMLElement).textContent = mmss(
			j === next ? Math.min(clockAt(t, p), recorded) : recorded,
		);
	});
	if (i === index) showFrame(frameAt(t, p));
	const list = el.querySelector(".steps") as HTMLElement;
	const bottom = list.scrollHeight - list.clientHeight;
	if (scrolledTo.get(list) !== bottom) {
		scrolledTo.set(list, bottom);
		list.scrollTo({ top: bottom, behavior: reduce || p < 0.2 ? "instant" : "smooth" });
		list.classList.toggle("cut", bottom > 0);
	}
	const bar = barOf(i);
	if (!bar.classList.contains("out")) bar.style.setProperty("--p", Math.min(1, p / t.total).toFixed(4));
};

const instant = (el: HTMLElement, change: () => void) => {
	el.classList.add("reset");
	change();
	void el.offsetWidth;
	el.classList.remove("reset");
};

const go = (i: number, p = 0, animate = !reduce) => {
	const previous = index;
	index = (i + timed.length) % timed.length;
	position = p;
	const el = sessionEls[index] as HTMLElement;
	instant(el, () => draw(index, position));
	tabEls.forEach((tab, j) => {
		tab.setAttribute("aria-selected", String(j === index));
		tab.tabIndex = j === index ? 0 : -1;
	});
	if (previous === index) {
		el.classList.add("on");
		return;
	}
	const bar = barOf(previous);
	const finished = Number.parseFloat(bar.style.getPropertyValue("--p") || "0") > 0.97;
	if (finished && animate) {
		bar.classList.add("out");
		setTimeout(() => {
			instant(bar, () => {
				bar.classList.remove("out");
				bar.style.setProperty("--p", "0");
			});
		}, 520);
	} else {
		setTimeout(() => instant(bar, () => bar.style.setProperty("--p", "0")), animate ? 420 : 0);
	}
	const old = sessionEls[previous] as HTMLElement;
	if (animate) {
		for (const a of old.getAnimations()) a.cancel();
		const out = old.animate(
			[
				{ opacity: 1, transform: "none" },
				{ opacity: 0, transform: "translateY(-6px)" },
			],
			{ duration: 240, easing: EASE, fill: "forwards" },
		);
		out.onfinish = () => {
			if (sessionEls[index] !== old) old.classList.remove("on");
			out.cancel();
		};
		el.classList.add("on");
		for (const a of el.getAnimations()) a.cancel();
		el.animate(
			[
				{ opacity: 0, transform: "translateY(8px)" },
				{ opacity: 1, transform: "none" },
			],
			{ duration: 440, delay: 170, easing: EASE, fill: "backwards" },
		);
	} else {
		old.classList.remove("on");
		el.classList.add("on");
	}
};

const tick = (now: number) => {
	const dt = Math.min(0.1, (now - last) / 1000);
	last = now;
	if (!userPaused && seen) {
		position += dt;
		if (position >= (timed[index]?.total ?? 0)) go(index + 1);
		else draw(index, position);
	}
	requestAnimationFrame(tick);
};

const setControl = () => {
	control.dataset.state = userPaused ? "paused" : "playing";
	(control.querySelector("span") as HTMLElement).textContent = userPaused ? "Play" : "Pause";
};

go(0, 0);
setControl();
control.addEventListener("click", () => {
	userPaused = !userPaused;
	setControl();
});
const jump = (i: number) => go(i, userPaused ? (timed[(i + timed.length) % timed.length]?.total ?? HOLD) - HOLD : 0);
tabs.addEventListener("click", (event) => {
	const tab = (event.target as Element).closest<HTMLElement>(".tab");
	if (tab) jump(tabEls.indexOf(tab));
});
tabs.addEventListener("keydown", (event) => {
	const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
	if (!step) return;
	event.preventDefault();
	const i = (index + step + timed.length) % timed.length;
	jump(i);
	tabEls[i]?.focus();
});
new IntersectionObserver(
	(entries) => {
		for (const entry of entries) seen = entry.isIntersecting;
	},
	{ threshold: 0.2 },
).observe(byId("win"));
requestAnimationFrame((now) => {
	last = now;
	requestAnimationFrame(tick);
});
