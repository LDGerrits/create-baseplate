---
"create-baseplate": patch
---

Fewer check failures that cost agents time. In a TypeScript game, `expect(...).never` passes `jest/valid-expect`, `while (true)` loops pass `no-unnecessary-condition`, the check no longer rewrites `$tuple(...)` and `LuaTuple` into a plain array (it reports them), and it names the ESLint rules whose fixes it applied. In both languages, a service with an engine spec beside it (`<Name>Service.engine.spec`) satisfies the rule that a service has a spec.
