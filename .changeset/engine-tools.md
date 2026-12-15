---
"create-baseplate": patch
---

The offline engine and renderers took new names: ree is now r-engine (0.29.0), rur is r-interface (0.28.0) and ror is r-object (0.27.0). Their commands and environment variables are renamed with them: `R_INTERFACE_ROBLOX_CONTENT` in `.env` replaces `RUR_ROBLOX_CONTENT`. The offline engine is closer to Roblox's physics and terrain and lays out UI without a renderer; `mise run play -- --window` can be resized, orbits the camera with a right-drag and draws name tags at their real size.
