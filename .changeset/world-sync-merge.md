---
"create-baseplate": patch
---

Pulling or switching branch while Studio is open no longer stops the sync. When `world/` changed since the place was built, `mise run sync` (and the save watcher) merges what Studio changed into the new `world/`: files only Studio changed are taken, files both changed are merged three ways (rbx-merge for `.rbxm`), and a conflict is listed with the steps to resolve it. It needs git; without it the sync still refuses. Studio's place shows the pulled changes after `forge restart`.

A first sync of an untouched game changes nothing: the world ships the empty `StarterCharacterScripts` and the `UseImprovedCharacterEvents` property of `StarterPlayer` that Studio would otherwise add.
