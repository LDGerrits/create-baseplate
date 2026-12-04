---
name: add-feature
description: Add a feature to the game: a service, its network events, a controller, UI and tests. Use when asked for a new mechanic, system or screen, such as a shop, a quest or a daily reward.
---

# Add a feature

Is it a feature? If the game could ship without it, yes; if other code would break without it (currency, the player's data), it's a system: put it in `game/<system>/` instead of `features/`, laid out the same way, and let features import it. `game/` never imports a feature: for many contributors to one owner, have the feature register with a registry in `game/`; for a fact others react to, export a typed signal from the emitter.

Create the feature's folder in kebab-case (`features/daily-reward/`), with `server/<name>-service.ts` holding a `@Service()` class and, if the client takes part, `client/<name>-controller.ts` holding a `@Controller()` class. The entry scripts start every class in files named like that, so there is nothing to import. In a multi-place game the feature goes in `projects/common/src/` for every place, or in a place's own `src/`. Then make it do something:

1. **Rules first.** Put the rules in the service, as methods a spec can call: ownership, cost, cooldowns, limits. The clients ask; nothing the client sends is true until the service checks it. Write the spec for each rule before the code that uses it (`write-tests` skill).
2. **Network**, when client and server talk: events in a `shared/<name>-network.ts` that both import. Give each client-to-server event `rateLimit(<seconds>)` in `createServer`'s `middleware`, with `seconds` the fastest a real player does the action. The game's first request adds `rateLimit` (below) to `src/platform/network/server/rate-limit.ts`. A daily reward's network is below.
3. **Controller.** Keep what the UI shows, and let the root component subscribe to it (`.agents/skills/build-ui/SKILL.md`).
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

The service makes its side with `DailyRewardNetwork.createServer({ middleware: { request: [rateLimit(0.2)], claim: [rateLimit(1)] } })`, and the controller with `DailyRewardNetwork.createClient({})`. The middleware drops a player's event that comes sooner than `seconds` after their last:

```ts
// src/platform/network/server/rate-limit.ts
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

A system announces a change with a typed signal; features subscribe, so the system never imports them:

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
