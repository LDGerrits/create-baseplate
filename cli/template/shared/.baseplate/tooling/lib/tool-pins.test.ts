import assert from "node:assert/strict";
import { test } from "node:test";
import { kitToolDrift } from "./tool-pins.ts";

const MISE = `[tools]
node = "24.22.1"
"github:rojo-rbx/rojo" = "7.7.1"
"github:Anime-Vanguards/roblox-engine-emulator" = { version = "0.18.0", bin = "ree" }

[settings]
locked = true
`;

test("names each tool the tooling runs that mise.toml pins at another version than the tooling's", () => {
	const built = {
		"github:rojo-rbx/rojo": "7.7.1",
		"github:Anime-Vanguards/roblox-engine-emulator": "0.17.0",
		"github:lune-org/lune": "0.11.1",
	};
	assert.deepEqual(kitToolDrift(built, MISE), [
		{ name: "github:Anime-Vanguards/roblox-engine-emulator", pinned: "0.18.0", built: "0.17.0" },
	]);
});

test("finds nothing where the pins are the tooling's", () => {
	assert.deepEqual(kitToolDrift({ "github:rojo-rbx/rojo": "7.7.1" }, MISE), []);
});
