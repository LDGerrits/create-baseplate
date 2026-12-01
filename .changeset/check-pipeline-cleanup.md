---
"create-baseplate": patch
---

In a TypeScript game the check's StyLua and Biome now format side by side, and the commit hook formats staged Luau files with StyLua as a Luau game's does. Without the network, fetching Roblox's types for luau-lsp says it needs the network once instead of crashing. A Luau game's check runs once more by itself when a file changed while it ran, as a TypeScript game's already did.
