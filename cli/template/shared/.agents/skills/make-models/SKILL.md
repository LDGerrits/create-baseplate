---
name: make-models
description: Make a 3D model for the game as a file, look at it as Roblox would show it, and hand it over for import. Use when the user asks for a prop, scenery, a building piece, a weapon or another mesh, gives a picture to model after, or wants a .glb checked before it is uploaded.
---

# Make a 3D model

## Which way

- **A simple shape:** build it from parts, in code or in Studio. It needs no upload, and takes a color or a material at any time. `mise run render --script` shows it.
- **A shape that changes while the game runs:** an `EditableMesh` from the game's code. `mise run render --script` shows that too, but without a shadow, as Roblox draws it.
- **A prop, scenery, a building piece:** three.js, below. A script in `art/` builds the model, so it can be read, changed and built again, and it needs nothing installed.
- **Something sculpted, a character with bones, or a mesh with far too many triangles:** Blender, at the end. Ask the user before installing it.
- **Roblox's own generator** (`generate_mesh` in Studio's MCP): only when the user asks for it, since it uploads an asset to their account.

## 1. Settle what it is

Its size in studs (a character is about 5 high), what moves on it, how close players come, and the game's style: look at a picture of what is already there. With a picture to go by, open it, and write down its outline, its proportions and its colors before you start. Ask whether to match it or only to take its style, if the user didn't say.

## 2. Build it with three.js

`art/<name>.mjs` exports a function that returns a group. **Each child of the group becomes one mesh**, one `MeshPart` in Roblox, so make a child only for what moves or is colored by itself, and name it. Give a child that moves its origin where it turns: a lid at its hinge.

```js
export default async ({ THREE, addon }) => {
	const { RoundedBoxGeometry } = await addon("geometries/RoundedBoxGeometry.js");
	const wood = new THREE.MeshStandardMaterial({ color: "#a0622d" });
	const iron = new THREE.MeshStandardMaterial({ color: "#3d4654" });
	const box = (material, [x, y, z], [width, height, depth]) => {
		const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, 2, 0.06), material);
		mesh.position.set(x, y, z);
		return mesh;
	};

	const body = new THREE.Group();
	body.name = "Body";
	body.add(box(wood, [0, 1, 0], [4, 2, 2.6]));
	for (const x of [-1.4, 1.4]) body.add(box(iron, [x, 1.05, 0], [0.4, 2.1, 2.7]));

	const lid = new THREE.Group();
	lid.name = "Lid";
	lid.position.set(0, 2.1, -1.3);
	lid.rotation.x = -0.5;
	lid.add(box(wood, [0, 0.35, 1.3], [4, 0.7, 2.6]), box(iron, [0, 0.2, 2.65], [0.6, 0.8, 0.2]));

	return new THREE.Group().add(body, lid);
};
```

- One unit is one stud, Y is up, the front faces +Z, and the model stands on 0.
- The function gets `THREE`, `addon(path)` for a file of `three/addons/`, and `canvas(width, height)` to paint a texture on. Don't import anything else.
- **Color:** plain colors are enough for most styles, and are kept as vertex colors. For grain, dirt or a drawing, paint one texture on a canvas for the whole part (`map: new THREE.CanvasTexture(canvas(512, 512))`, with `colorSpace = THREE.SRGBColorSpace`), and lay the UVs out on it. **Beside a normal, roughness or metal map Roblox ignores vertex colors**, so everything has to be in the texture then.
- **Only the mesh and its textures come along.** Lights, shaders and animation are made again in Roblox.
- **Close every shape**, and put details on it a little sunk in, not floating: Roblox doesn't draw a face from behind.
- **Triangles:** 20,000 a mesh is what Roblox refuses above, not what to aim for. A prop that's everywhere does with a few hundred. What nobody sees up close, such as rivets, belongs in the texture.

## 3. Look at it

`mise run render --model art/<name>.mjs` builds it, writes `art/<name>.glb`, prints its size and what to fix, and gives one picture from four sides, drawn as Roblox draws it, without an upload. `--view front` gives one side, larger. The first run downloads three.js. In a game with several places, name one first (`mise run render lobby --model …`): the picture gets its lighting.

Open the picture every time, and fix the largest difference first: outline, proportions, where things sit, color, then detail. Better detail doesn't save a wrong shape. With a picture to go by, look at both from the same side. Stop when what's left can't be seen from where players stand.

When a normal map's bumps look like dents, its green channel is the other way around: set the material's `normalScale` to `new THREE.Vector2(1, -1)`.

## 4. Show it in Studio

Where Studio is installed, look at the finished model in real Roblox, still without an upload: `mise run studio`, then the same command with `--studio`. It adds a picture from Studio, taken from the same side, and leaves the model there as `workspace["<name> (not uploaded)"]`, high above the map. The `drive-studio` skill says whose Studio that is and how to end it.

- To see it in its place, move it with the MCP's `execute_luau`: `:PivotTo(CFrame.new(x, y, z))`, with `y` the ground, since its pivot is under it. Then take a `screen_capture`.
- It is only for looking: it is gone when that Studio closes, and saves and playtests leave it out. Don't copy it or set its `Archivable`, or blank parts end up in the map.
- `Plastic`, what a new mesh is made of, has a fine grain in Studio that the offline picture leaves out. Where that looks wrong, set `Material` to `SmoothPlastic` after the import, and say so in the hand-over.

## 5. Hand it over

An upload is permanent and moderated, so the user does it, with Studio's 3D Importer. Tell them the file, its size in studs, its meshes, and where to put it: `ReplicatedStorage.Assets` when code clones it, else its place in the map. The importer's size has to be the one `render` printed, with **Scale Unit** at studs.

Until then **the import is not tested**: say so, and whether you saw the model in Studio. After it, compare with your picture: size, front, colors, and where each part turns. Then:

- Set `CollisionFidelity`: `Box` or `Hull` for a prop, and `CanCollide` off for what nobody walks into.
- Weld what doesn't move to the main part, and joint what does.
- Save it into the game's files with `mise run save` (the `edit-world` skill). <!-- when: managed=full -->
- Keep the script and the `.glb` in `art/`. A changed model is a new upload with a new asset ID.

## With Blender

A Python script in `art/`, run with `blender --background --python art/<name>.py`, keeps the model as code there too. On a Mac the program is `/Applications/Blender.app/Contents/MacOS/Blender`.

- Export with `bpy.ops.export_scene.gltf(filepath=..., export_format="GLB", export_apply=True)`. One unit is one stud, and Blender's front, -Y, becomes the model's front.
- Bake what a material computes (noise, bevels, shadows) into PNG textures first: only textures and vertex colors are exported.
- To make a heavy mesh lighter, use the `DECIMATE` modifier, and look at the picture again: outlines hold up, small round things turn angular.
- Then check the file as above: `mise run render --model art/<name>.glb`.
