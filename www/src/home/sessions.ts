// Three Claude Code sessions in a new starter game, each given a longer prompt than the one shown
// (the feature, plus how the UI should look and how to test and play it). The steps are a few of
// each session's, at the times they happened; the frames are the game's own pictures.

export interface Frame {
	readonly src: string;
	readonly alt: string;
	readonly tag: string;
}

export interface Step {
	readonly t: number;
	readonly text: string;
	readonly kind?: "fail" | "pass";
	readonly checkDuration?: string;
	readonly error?: string;
	readonly frame?: Frame;
}

export interface Session {
	readonly id: string;
	readonly task: string;
	readonly duration: number;
	readonly steps: readonly Step[];
}

export const START: Frame = {
	src: "/home/demo/start.jpg",
	alt: "The starter game: a player on a baseplate, with a coin counter",
	tag: "The starter game",
};

const played = (id: string, name: string, alt: string, tag: string): Frame => ({
	src: `/home/demo/${id}/${name}.jpg`,
	alt,
	tag: `mise run play · ${tag}`,
});

export const SESSIONS: readonly Session[] = [
	{
		id: "shop",
		task: "Add a shop where players spend coins on a speed boost.",
		duration: 547.3,
		steps: [
			{ t: 155, text: "Wrote the purchase, its remote and tests" },
			{
				t: 407,
				text: "Wrote the UI, looked at it, fixed two things",
				frame: {
					src: "/home/demo/shop/story.jpg",
					alt: "The shop's story, rendered without Studio: a blue panel with a speed boost and a green Buy button",
					tag: "ShopPanel's story, rendered headless",
				},
			},
			{
				t: 421,
				kind: "fail",
				text: "Check failed",
				error:
					"TypeError: Table type '{| coins: number |}' not compatible with type 'PlayerData' because the former is missing field 'speedBoostEndsAt'",
			},
			{ t: 429, kind: "pass", text: "Check passed", checkDuration: "2.5s" },
			{
				t: 436,
				text: "Played it: clicked Shop",
				frame: played("shop", "open", "The game with the shop open over the baseplate", "clicked Shop"),
			},
			{
				t: 436,
				text: "Clicked Buy: walk speed 32",
				frame: played(
					"shop",
					"bought",
					"The shop after buying: the boost counts down, and a 2x timer shows above the coins",
					"clicked Buy",
				),
			},
			{
				t: 515,
				text: "Added a boost timer, played again",
				frame: played(
					"shop",
					"walked",
					"The player walking with the boost, its timer above the coin counter",
					"walked for 2 s",
				),
			},
		],
	},
	{
		id: "quests",
		task: "Add daily quests that reward coins.",
		duration: 640.5,
		steps: [
			{ t: 159, text: "Wrote the quest rules, server and a spec" },
			{
				t: 449,
				text: "Wrote the UI and looked at each story",
				frame: {
					src: "/home/demo/quests/story.jpg",
					alt: "The quests window's story, rendered without Studio: three quests with progress bars and Claim buttons",
					tag: "QuestsWindow's story, rendered headless",
				},
			},
			{
				t: 518,
				kind: "fail",
				text: "End-to-end test failed",
				error: "tests/e2e/quests.luau:22: timed out waiting for the server's checks",
			},
			{
				t: 547,
				kind: "fail",
				text: "Check failed",
				error:
					"TypeError: Table type '{| coins: number |}' not compatible with type 'PlayerData' because the former is missing field 'quests'",
			},
			{ t: 559, kind: "pass", text: "Check passed", checkDuration: "2.6s" },
			{
				t: 571,
				text: "Played it: walked and jumped",
				frame: played(
					"quests",
					"open",
					"The game with the quests window open: walking and jumping done, playing at 0:32 of 5:00",
					"clicked Quests",
				),
			},
			{
				t: 571,
				text: "Claimed the walk quest: 25 coins",
				frame: played("quests", "claimed", "The walk quest marked done, and the coin counter at 25", "clicked Claim"),
			},
		],
	},
	{
		id: "daily-reward",
		task: "Add a daily login reward.",
		duration: 594,
		steps: [
			{ t: 109, text: "Wrote the streak rule, server and a spec" },
			{
				t: 370,
				kind: "fail",
				text: "Type check failed",
				error: `TypeError: Expected this to be '"claimed" | "locked" | "today"' but got 'string | string | string'`,
			},
			{
				t: 427,
				text: "Wrote the UI and looked at each story",
				frame: {
					src: "/home/demo/daily-reward/story.jpg",
					alt: "The calendar's story, rendered without Studio: seven days of rewards, day 7 a chest",
					tag: "DailyRewardCalendar's story, rendered headless",
				},
			},
			{ t: 490, kind: "pass", text: "Check passed", checkDuration: "2.9s" },
			{
				t: 501,
				text: "Played it: the calendar opens on join",
				frame: played("daily-reward", "open", "The game with the daily rewards calendar open on day 1", "joined"),
			},
			{
				t: 501,
				text: "Claimed day 1: 50 coins",
				frame: played("daily-reward", "claimed", "Day 1 checked off, and the coin counter at 50", "clicked Claim"),
			},
		],
	},
];
