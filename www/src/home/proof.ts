// "It checks, plays and looks.": a story told by scrolling. The step crossing the middle of the
// screen picks the figure the panel shows, and the figure plays its lines again. On a phone every
// figure sits under its own step, and the stylesheet shows them all.
const steps = [...document.querySelectorAll<HTMLElement>(".proof-step")];
const wide = matchMedia("(min-width: 901px)");

// A figure that plays its lines as it comes into view plays them again each time its step opens.
const replay = (pane: HTMLElement) => {
	for (const figure of pane.querySelectorAll<HTMLElement>(".reveal.in")) {
		figure.classList.replace("in", "wait");
		void figure.offsetWidth;
		figure.classList.replace("wait", "in");
	}
};

let current: HTMLElement | undefined;
const open = (step: HTMLElement) => {
	if (step === current) return;
	current = step;
	for (const other of steps) {
		const on = other === step;
		other.classList.toggle("on", on);
		const pane = document.getElementById(other.dataset.pane ?? "");
		if (pane !== null) pane.hidden = !on;
	}
	const pane = document.getElementById(step.dataset.pane ?? "");
	if (pane !== null && wide.matches) replay(pane);
};

// The panel sticks in the middle of the screen, whichever figure makes it tall.
const panel = document.querySelector<HTMLElement>(".proof-panel");
if (panel !== null) {
	const centre = () => {
		panel.style.top = `${Math.max(24, (innerHeight - panel.offsetHeight) / 2)}px`;
	};
	new ResizeObserver(centre).observe(panel);
	addEventListener("resize", centre);
}

if (steps[0] !== undefined) {
	open(steps[0]);
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) if (entry.isIntersecting) open(entry.target as HTMLElement);
		},
		{ rootMargin: "-50% 0px -50% 0px" },
	);
	for (const step of steps) observer.observe(step);
}

export {};
