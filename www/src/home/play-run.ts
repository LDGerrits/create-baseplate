// The play figure: a recorded run of `mise run play` on the starter, shown as it happened. Each line
// appears with the picture it names, and the game's clock runs up to the line's time. Without
// JavaScript the figure stays at the end of the run; with reduced motion it waits there for Play.
const figure = document.querySelector<HTMLElement>(".play-run");
const control = document.getElementById("run-ctl") as HTMLButtonElement | null;

if (figure !== null && control !== null) {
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
	let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
	const setPaused = (value: boolean) => {
		paused = value;
		control.dataset.state = paused ? "paused" : "playing";
		(control.querySelector("span") as HTMLElement).textContent = paused ? "Play" : "Pause";
	};
	const start = () => {
		playing = true;
		void play();
	};
	const stop = () => {
		playing = false;
		run += 1;
	};
	setPaused(paused);

	control.addEventListener("click", () => {
		if (paused) {
			setPaused(false);
			start();
		} else {
			setPaused(true);
			stop();
		}
	});

	new IntersectionObserver(
		(entries) => {
			const visible = entries.some((entry) => entry.isIntersecting);
			if (visible && !playing && !paused) start();
			else if (!visible && playing) stop();
		},
		{ threshold: 0.4 },
	).observe(figure);
}
