---
"create-baseplate": patch
---

Running `create-baseplate adopt` again to finish an adoption tells the files it wrote the first time from uncommitted work of yours: it names yours, and the `git add` it suggests takes its own files and none of yours, or says which hold both. What you did with the first run's files stays: a `.baseplate-new` you are merging is left as it is, one you merged and deleted doesn't return, and your edits of `mise.toml` aren't taken for a file that was there before.
