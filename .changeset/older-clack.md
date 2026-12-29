---
"create-baseplate": patch
---

`mise run upgrade` works again. It stopped in 0.15.5 with `ERR_PNPM_NO_MATURE_MATCHING_VERSION`, because the CLI used a package that was only days old, which a game refuses.
