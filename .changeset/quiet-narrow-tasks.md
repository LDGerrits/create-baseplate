---
"create-baseplate": patch
---

The narrow tasks (`mise run test`, `ui`, `build`, `analyze`, `compile`) print only their own result. The packages, generated files and Sloptor's compile they depend on no longer echo their commands or print a banner; when one of them fails, its output still shows in full.
