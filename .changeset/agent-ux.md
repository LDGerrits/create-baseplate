---
"create-baseplate": minor
---

Agents get further on the first try. The testing skill has a working test of server state and rejoining (the old instructions didn't type-check), and engine specs moved to a file read only when needed. `play`'s `click` picks the button when a frame has the same name, where it used to click the frame and report success. The check no longer lists the rules every new game starts without. A failed end-to-end test now leads with the cause instead of the timeout it set off, `mise run play` says when each picture was taken, and two lines of noise are gone from their output.

After creating a game, the next steps start with playing it: `mise run play -- --window` opens it in a window, without Studio.
