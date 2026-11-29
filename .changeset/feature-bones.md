---
"create-baseplate": minor
---

`mise run feature <name>` writes only an empty service and controller and registers them in the entry scripts, so they start with the game; `--system` and `--server` stay. It no longer writes a network module, a spec, an end-to-end test or a starter rule, and `--component` is gone: the `add-feature` skill shows the network module, and the `write-tests` skill the end-to-end harness, to start from. The check still fails until the service has a spec.
