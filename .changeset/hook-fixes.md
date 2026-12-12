---
"create-baseplate": patch
---

The edit hook now also reports the source rules' problems in the file you just wrote (a remote with no validators, client code reaching into ServerScriptService, a Flamework service the start glob misses), and the guard no longer blocks commands that only mention `mise run publish` or another guarded command in a quoted string, such as a commit message, a pull request body or a `grep`. A game made with only some agent tools no longer fails its first commit on tests of the tools it left out.
