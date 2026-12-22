---
"create-baseplate": patch
---

A game whose project file mounts `server/`, `client/` and `shared/` folders inside feature folders (`src/shop/server`), as Rogen writes it from a `generate:before` task, passes the check. It used to fail on every file outside `src/server`, `src/client` and `src/shared`.
