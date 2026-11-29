---
"create-baseplate": patch
---

Safer publishing and world checks:

- The place check no longer crashes on a Script in a client-visible service outside the packages.
- The check fails on any script that comes from the world (a `.luau` file, a script inside an `.rbxm` model, or one a project file makes) and on `require(<asset id>)` outside the packages. Code belongs in `src/`.
- `mise run publish` ships `build/release.rbxl`: the build without `DevPackages`, specs, stories, storybooks and Rojo's link attributes, which `mise run check` also builds and verifies.
- The dev publish skips a commit that is no longer main's head, so an older CI run can't put dev back in time.
- A union in the place now fails the check (import it as a `MeshPart`); `SurfaceAppearance`, wraps and editable images and meshes still warn, with what to do after a CI publish.
- On pull requests, CI writes each changed world `.rbxm` as rbx-merge's text to the job summary.
- The docs say how to roll back a release and restore data, and which platforms ree, ror and rbx-merge support, and what `mise install` does on the others.
