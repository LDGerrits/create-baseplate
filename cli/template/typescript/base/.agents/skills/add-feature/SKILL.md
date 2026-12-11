---
name: add-feature
description: Add a feature to the game: a service, its network events, a controller, UI and tests. Use when asked for a new mechanic, system or screen, such as a shop, a quest or a daily reward.
---

# Add a feature

A small feature goes flat in the side folders: `src/server/<name>-service.ts` holding a `@Service()` class and, if the client takes part, `src/client/<name>-controller.ts` holding a `@Controller()` class. One with several files of its own gets a folder in kebab-case in each side that has code for it: `src/server/daily-reward/`, `src/client/daily-reward/` and `src/shared/daily-reward/`. The entry scripts start every class in files named like that, so there is nothing to import. Then make it do something:

1. **Rules first.** Put the rules in the service, as methods a spec can call: ownership, cost, cooldowns, limits. The clients ask; nothing the client sends is true until the service checks it. Write the spec for each rule before the code that uses it (`write-tests` skill).
2. **Network**, when client and server talk: events in a `shared/<name>-network.ts` that both import. Give each client-to-server event `rateLimit(<seconds>)` in `createServer`'s `middleware`, with `seconds` the fastest a real player does the action. The game's first request adds `rateLimit` (below) to `src/server/rate-limit.ts`. A daily reward's network is below.
3. **Controller.** Input and the server's events. What the UI shows goes in the game's state library, where it has one (the State section of `AGENTS.md`); without one, the controller keeps it and the UI subscribes to it (`.agents/skills/build-ui/SKILL.md`).
4. **UI.** A component in `client/` with a story, and look at its picture (`mise run ui -- --filter <name>`): text cut off, overlap, the empty state.
5. **End to end.** A request from the client through the real server and remotes in `tests/e2e/<name>.luau`, from the harness in the `write-tests` skill.
6. **`mise run check`** until it passes.

## A network module

A daily reward's, which both sides import:

```ts
import { Networking } from "@flamework/networking";

interface ClientToServer {
	request(): void;
	claim(): void;
}

interface ServerToClient {
	changed(secondsLeft: number): void;
}

export const DailyRewardNetwork = Networking.createEvent<ClientToServer, ServerToClient>();
```

Where events go one way only, type the other side `object` (`Networking.createEvent<ClientToServer, object>()`): the lint refuses an empty interface.

The service makes its side with `DailyRewardNetwork.createServer({ middleware: { request: [rateLimit(0.2)], claim: [rateLimit(1)] } })`, and the controller with `DailyRewardNetwork.createClient({})`. The middleware drops a player's event that comes sooner than `seconds` after their last:

```ts
// src/server/rate-limit.ts
import type { Networking } from "@flamework/networking";
import { Players } from "@rbxts/services";

export function rateLimit<I extends readonly unknown[]>(seconds: number): Networking.EventMiddleware<I> {
	const last = new Map<Player, number>();
	Players.PlayerRemoving.Connect((player) => last.delete(player));
	return (processNext) =>
		(player, ...args) => {
			if (player === undefined || os.clock() - (last.get(player) ?? -math.huge) < seconds) return;
			last.set(player, os.clock());
			return processNext(player, ...args);
		};
}
```

## Signals and cleanup

A service announces a change with a typed signal; the code that cares subscribes, so the service never imports it:

```ts
import Signal from "@rbxutil/signal";

// A field of the service:
readonly changed = new Signal<[player: Player, coins: number]>();

// Where the value changes:
this.changed.Fire(player, counter.Value);
```

A listener connects in its `onStart`:

```ts
this.currency.changed.Connect((player, coins) => {
	if (this.earn(player, coins)) this.award(player);
});
```

What a service starts for one tagged part, player or round goes in a Janitor, destroyed when that thing goes:

```ts
const janitor = new Janitor<{ respawn: thread }>();
this.janitors.set(coin, janitor);
janitor.Add(
	coin.Touched.Connect((hit) => {
		// ...
	}),
);
```

```ts
CollectionService.GetInstanceRemovedSignal(COIN_TAG).Connect((coin) => {
	this.janitors.get(coin)?.Destroy();
	this.janitors.delete(coin);
});
```

Where a feature keeps player data or state, follow the section in `AGENTS.md` for the game's data or state library.
