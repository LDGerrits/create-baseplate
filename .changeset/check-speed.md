---
"create-baseplate": minor
---

`mise run check` is faster. On files it already passed on, it says so in half a second instead of running again; `mise run check --all` runs it all the same. A pass covers every file git tracks or would, the source and world files it ignores, the packages you have and the versions of the tools. When something did change, the step that opens your code as the editor does works while the type-check runs instead of after it: a new game's check went from 3.2 to 2.1 seconds in roblox-ts, and from 2.0 to 1.4 in Luau. Two checks in one folder take turns; before, one could fail on a place file the other was still writing.
