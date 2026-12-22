---
"create-baseplate": patch
---

The `editor` steps of the check give up on a language server when it says nothing for two minutes, not when it needs more than two minutes, so a busy machine no longer fails them.
