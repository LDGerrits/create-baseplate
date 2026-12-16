## World and Studio

Studio owns this game's place and its world, the map and lighting: Rojo syncs only the code into it, and the repo has no `world/`. luau-lsp doesn't know the world's instances, so `workspace.SpawnLocation` fails the check. Reach one with `WaitForChild` or `FindFirstChildOfClass` and check its class. The tests run in a place made of the code alone, so a spec or an end-to-end test creates the instances it needs. If the place streams (`StreamingEnabled`, the user's choice), the client may not have a part yet: wait for it with `WaitForChild` and a timeout.

To see or change the map, use the edit-world skill, which builds in the user's Studio through its MCP. Without Studio's tools you can't see the map: write the code and its tests, hand the user a Command Bar script for it, and say it is unseen (the skill has the steps). The user saves the place and publishes it from Studio. `mise run dev` serves the code; the user connects the Rojo plugin in Studio to it.
