# Art and large models

- Models from Studio's 3D Importer point to their meshes and textures by asset ID, so they stay small; so does a mesh from `generate_mesh`, a `MeshPart`. A model that holds its mesh or physics data itself is a large blob in one property: its diff shows that the blob changed, not how, and two branches that both changed it conflict. Keep such a model as its own `Model`.
- Prefer a `MeshPart` to a union (`PartOperation`): Open Cloud's place publishing doesn't update unions, `SurfaceAppearance` or wrap layers, so after changing one the user publishes from Studio, and the check warns about each. Export a union and import it as a `MeshPart` instead.
- Source art (`.fbx`, `.blend`, `.psd`) goes outside `world/`, such as in `art/`. `.gitattributes` stores it in Git LFS, which each machine sets up once with `git lfs install`; it can't be merged, so lock a file (`git lfs lock <path>`) while you change it.
- Uploading a mesh or texture again gives it a new asset ID: update the instances that use it.
