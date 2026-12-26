import assert from "node:assert/strict";
import test from "node:test";
import { isReadOnlyError, setsReadOnly } from "./read-only.ts";

test("setsReadOnly finds a file worth a second look", () => {
	assert.ok(setsReadOnly('mesh.MeshId = "rbxassetid://1"'));
	assert.ok(setsReadOnly("part.Mass += 3"));
	assert.ok(!setsReadOnly("if part.Mass == 3 then return part.Mass end"));
	assert.ok(!setsReadOnly("part.Transparency = 0.5"));
	assert.ok(!setsReadOnly("part.Size = Vector3.one"));
	assert.ok(!setsReadOnly("profile.Data = value"));
});

test("isReadOnlyError keeps what is about a property that can be read", () => {
	const line = (name: string) => `src/a.luau [game/A](3,2): TypeError: Property ${name} of type 'Part' is read-only`;
	assert.ok(isReadOnlyError(line("Mass")));
	assert.ok(!isReadOnlyError(line("Nope")));
	assert.ok(!isReadOnlyError("src/a.luau(3,2): TypeError: Property 'x' does not exist on type 'Part'"));
});
