---
"create-baseplate": patch
---

Agents can no longer kill processes by name, pattern or port (`pkill`, `killall`, `kill $(pgrep ...)`, `taskkill /IM`, `Stop-Process -Name`), which on a machine with several agents and Studio sessions can hit somebody else's, or the agent itself. Killing a pid they have still works.

`AGENTS.md` now opens with a place for what your game is, who plays it and what you never give up, asks an agent to tell you when a rule is in its way instead of working around it, and says where knowledge about one feature goes. An upgrade adds these to your `AGENTS.md`; fill in "The game", or delete it if you say it elsewhere.
