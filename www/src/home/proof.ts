// "It checks, plays and looks.": three tabs, one panel. While the section is on screen the tabs take
// turns, each for about as long as its figure takes to play; a click or a key stops that for good.
// With reduced motion they wait for a click.
const list = document.querySelector<HTMLElement>(".proof-list");

if (list !== null) {
	const tabs = [...list.querySelectorAll<HTMLButtonElement>(".proof-tab")];
	const panes = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls") ?? "") as HTMLElement);
	// The play run's eleven seconds, and time to look at its last picture.
	const durations = [7000, 14000, 7500];
	const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
	let current = 0;
	let auto = !reduced;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let visible = false;

	// A figure that plays its lines as it comes into view plays them again each time its tab opens.
	const replay = (pane: HTMLElement) => {
		for (const figure of pane.querySelectorAll<HTMLElement>(".reveal.in")) {
			figure.classList.replace("in", "wait");
			void figure.offsetWidth;
			figure.classList.replace("wait", "in");
		}
	};

	const schedule = () => {
		clearTimeout(timer);
		if (!auto || !visible) return;
		list.style.setProperty("--dur", `${durations[current]}ms`);
		timer = setTimeout(() => select((current + 1) % tabs.length, false), durations[current]);
	};

	const select = (index: number, byUser: boolean) => {
		if (byUser && auto) {
			auto = false;
			list.classList.remove("auto");
		}
		current = index;
		tabs.forEach((tab, i) => {
			const on = i === index;
			tab.setAttribute("aria-selected", String(on));
			tab.tabIndex = on ? 0 : -1;
			(panes[i] as HTMLElement).hidden = !on;
		});
		replay(panes[index] as HTMLElement);
		// Restart the bar's fill for the tab that just opened.
		const bar = tabs[index]?.querySelector<HTMLElement>(".proof-bar i");
		if (bar !== null && bar !== undefined) {
			bar.style.animation = "none";
			void bar.offsetWidth;
			bar.style.animation = "";
		}
		schedule();
	};

	tabs.forEach((tab, i) => {
		tab.addEventListener("click", () => select(i, true));
		tab.addEventListener("keydown", (event) => {
			const step =
				event.key === "ArrowDown" || event.key === "ArrowRight"
					? 1
					: event.key === "ArrowUp" || event.key === "ArrowLeft"
						? -1
						: 0;
			if (step === 0) return;
			event.preventDefault();
			const next = (i + step + tabs.length) % tabs.length;
			select(next, true);
			tabs[next]?.focus();
		});
	});

	if (auto) list.classList.add("auto");
	new IntersectionObserver(
		(entries) => {
			visible = entries.some((entry) => entry.isIntersecting);
			if (visible) select(current, false);
			else clearTimeout(timer);
		},
		{ threshold: 0.35 },
	).observe(list);
}

export {};
