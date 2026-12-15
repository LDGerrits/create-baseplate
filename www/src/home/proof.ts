// "It checks, plays and looks.": the three figures stand one under the other in the panel, and the
// list beside them stays on screen, opening the step of the figure at the middle of the screen, its
// bar following how far you have scrolled through it. Nothing appears or disappears; without
// JavaScript every figure is still there and the links jump to them.
const steps = [...document.querySelectorAll<HTMLAnchorElement>(".proof-step")];
const panes = steps.map((step) => document.getElementById(step.dataset.pane ?? ""));
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

let current = -1;
const update = () => {
	const middle = innerHeight / 2;
	let index = 0;
	panes.forEach((pane, i) => {
		if (pane !== null && pane.getBoundingClientRect().top <= middle) index = i;
	});
	if (index !== current) {
		current = index;
		for (const [i, step] of steps.entries()) step.classList.toggle("on", i === index);
	}
	const pane = panes[index];
	if (pane === null || pane === undefined) return;
	const box = pane.getBoundingClientRect();
	const through = Math.min(1, Math.max(0, (middle - box.top) / box.height));
	steps[index]?.style.setProperty("--p", through.toFixed(3));
};

if (steps.length > 0) {
	update();
	addEventListener("scroll", update, { passive: true });
	addEventListener("resize", update);
	steps.forEach((step, i) => {
		step.addEventListener("click", (event) => {
			const pane = panes[i];
			if (pane === null || pane === undefined) return;
			event.preventDefault();
			pane.scrollIntoView({ behavior: reduced.matches ? "auto" : "smooth", block: "center" });
		});
	});
}

export {};
