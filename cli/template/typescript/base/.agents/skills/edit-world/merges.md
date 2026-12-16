# Diffs and merges of the world

- A merge combines two branches' edits to different instances or properties. When both changed the same property, git reports the file as conflicted and rbx-merge keeps its report in `.rbxmerge/<path>/conflicts.txt`: set `resolution = ours|theirs|base` for each conflict, run `rbx-merge resolve --stash-dir .rbxmerge/<path> --out <path>`, and `git add <path>`. A conflict in `mise run save`'s merge prints the same steps.
- `rbx-merge diff <old> <new>` compares two `.rbxm` files directly; `git diff` shows the same text once `mise run install` has set up rbx-merge.
- A link between two files, such as a weld's `Part0` in another model, is a `Rojo_Target_<Property>` attribute holding the target's `Rojo_Id`, which textconv shows as an attribute.
- Studio joins touching parts with a `Snap` when it opens the place; syncback keeps the joint, with `Rojo_Id` attributes to link it. That, and Studio writing a file back with properties the original left out, can grow an `.rbxm` whose textconv diff shows little: the diff is what changed.
- Terrain is one blob that rbx-merge can't merge inside, so one person changes it at a time. When two branches both changed it, keep one side and redo the other's edit in Studio.
