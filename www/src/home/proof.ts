// "It checks, plays and looks.": the three figures stand one under the other in the panel, and the
// list beside them stays on screen, opening the step of the figure at the middle of the screen, which
// stands out from the dimmed others. Nothing appears or disappears; without JavaScript every figure
// is there at full strength and the titles' links jump to them.
const steps = [...document.querySelectorAll<HTMLElement>(".proof-step")];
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
		for (const [i, pane] of panes.entries()) pane?.classList.toggle("on", i === index);
	}
};

if (steps.length > 0) {
	document.querySelector(".proof-grid")?.classList.add("live");
	update();
	addEventListener("scroll", update, { passive: true });
	addEventListener("resize", update);
	steps.forEach((step, i) => {
		step.addEventListener("click", (event) => {
			if ((event.target as Element).closest(".more") !== null) return;
			const pane = panes[i];
			if (pane === null || pane === undefined) return;
			event.preventDefault();
			pane.scrollIntoView({ behavior: reduced.matches ? "auto" : "smooth", block: "center" });
		});
	});
}

export {};
