---
"create-baseplate": minor
---

A fully managed game keeps more of what you set in Studio. `world/` now holds the settings of `Players`, `HttpService`, `VoiceChatService` and the chat windows, and the translation tables in `LocalizationService`; before, a save left them out without a word. A save also names any changed setting of a service `world/` doesn't map, with the line that keeps it. Rojo is 7.8.1. When Studio opens but can't connect, as Studio 0.751 does with rbx-forge 2.4.1, `mise run studio` says so and goes on, and `mise run save` says how to save the map from Studio itself.
