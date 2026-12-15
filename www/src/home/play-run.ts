// The play figure: a recorded run of `mise run play` on the starter, shown as it happened. Each line
// appears with the picture it names, and the game's clock runs up to the line's time. Without
// JavaScript, or with reduced motion, the figure stays at the end of the run.
const figure = document.querySelector<HTMLElement>(".play-run");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

if (figure !== null && !reduced) {
	const frames = [...figure.querySelectorAll<HTMLImageElement>(".run-screen img")];
	const lines = [...figure.querySelectorAll<HTMLElement>(".run-lines .cl")];
	const clock = figure.querySelector<HTMLElement>("[data-clock]");
	let run = 0;
	let shown = 0;

	const sleep = (ms: number, id: number) =>
		new Promise<void>((resolve, reject) => setTimeout(() => (id === run ? resolve() : reject()), ms));
	const show = (frame: string | undefined) => {
		for (const img of frames) img.classList.toggle("on", img.dataset.frame === frame);
	};
	const setClock = (seconds: number) => {
		shown = seconds;
		if (clock !== null) clock.textContent = seconds.toFixed(1);
	};
	const tick = async (to: number, id: number) => {
		const from = shown;
		const ms = Math.min(1400, 250 + (to - from) * 18);
		const started = performance.now();
		while (id === run) {
			const t = Math.min(1, (performance.now() - started) / ms);
			setClock(from + (to - from) * (1 - (1 - t) ** 3));
			if (t === 1) return;
			await new Promise(requestAnimationFrame);
		}
	};

	const play = async () => {
		run += 1;
		const id = run;
		for (const line of lines) line.classList.add("off");
		show("start");
		setClock(0);
		try {
			await sleep(500, id);
			for (const line of lines) {
				await tick(Number(line.dataset.at), id);
				show(line.dataset.frame);
				for (const other of lines) other.classList.remove("now");
				line.classList.remove("off");
				line.classList.add("now");
				await sleep(line.classList.contains("finished") ? 300 : 850, id);
			}
			for (const line of lines) line.classList.remove("now");
			await sleep(6000, id);
			await play();
		} catch {}
	};

	let playing = false;
	new IntersectionObserver(
		(entries) => {
			const visible = entries.some((entry) => entry.isIntersecting);
			if (visible && !playing) {
				playing = true;
				void play();
			} else if (!visible && playing) {
				playing = false;
				run += 1;
			}
		},
		{ threshold: 0.4 },
	).observe(figure);
}
