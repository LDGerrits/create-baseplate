---
"create-baseplate": minor
---

`create-baseplate adopt` works for a roblox-ts project without a lockfile: it installed the packages with npm and then failed, looking for pnpm's lockfile. When an adoption's install fails, running `adopt` again now finishes it, in place of four commands to run by hand, and the error is printed once.
