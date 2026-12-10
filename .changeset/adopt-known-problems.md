---
"create-baseplate": patch
---

`adopt` no longer switches off a whole check step because your old code fails it. For the type-check, Selene, StyLua, ESLint and the editor's errors, it records how many problems each file already has in `.baseplate/project.json`'s `check.known`, and the step keeps running: a problem in any other file, or one more in a listed file, fails the check. Fix old ones whenever you like and lower their numbers. Steps whose failures aren't tied to a file, such as the place build or the tests, are still turned off whole in `check.off`.
