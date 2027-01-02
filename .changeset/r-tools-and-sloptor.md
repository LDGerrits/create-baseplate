---
"create-baseplate": patch
---

r-engine 0.42, r-interface 0.37 and r-object 0.39: in tests and `mise run play`, characters sit on seats they touch and jump as high as in Roblox, and layout, sounds and physics are closer to it. `mise run render` and `mise run cost` show light, particles and terrain closer to what Roblox draws.

TypeScript games compile with Sloptor 3.1, which brings back the output of a file that was gone for a moment during a build. Before, the game could wait forever for that module.
