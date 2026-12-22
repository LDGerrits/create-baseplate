---
"create-baseplate": minor
---

`create-baseplate adopt` works for a roblox-ts project without a lockfile: it installed the packages with npm and then failed, looking for pnpm's lockfile. When an adoption's install fails, running `adopt` again now finishes it, in place of four commands to run by hand, and the error is printed once. It tells the files it wrote the first time from uncommitted work of yours: it names yours, and the `git add` it suggests takes its own files and none of yours, or says which hold both. What you did with the first run's files stays: a `.baseplate-new` you are merging is left as it is, one you merged and deleted doesn't return, and your edits of `mise.toml` aren't taken for a file that was there before.
