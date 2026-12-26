--!strict
-- Runs in Studio, sent there by show-model.ts, which has left the model in `shared`: in pieces of base64, compressed.
-- Builds it from meshes and images that are only in this Studio's memory, so nothing is uploaded.

local AssetService = game:GetService("AssetService")
local EncodingService = game:GetService("EncodingService")
local HttpService = game:GetService("HttpService")

type Picture = { at: number, width: number, height: number }
type Part = {
	name: string,
	at: number,
	vertices: number,
	triangles: number,
	middle: { number },
	paint: { number },
	maps: { [string]: string },
	surface: boolean,
}

local packed = EncodingService:Base64Decode(buffer.fromstring(table.concat(shared.baseplateModel)))
shared.baseplateModel = nil
local bytes = EncodingService:DecompressBuffer(packed, Enum.CompressionAlgorithm.Zstd)
local start = 4 + buffer.readu32(bytes, 0)
local model: { name: string, height: number, pictures: { [string]: Picture }, parts: { Part } } =
	HttpService:JSONDecode(buffer.readstring(bytes, 4, start - 4))

local images: { [string]: Content } = {}
for name, picture in model.pictures do
	local size = Vector2.new(picture.width, picture.height)
	local pixels = buffer.create(picture.width * picture.height * 4)
	buffer.copy(pixels, 0, bytes, start + picture.at, buffer.len(pixels))
	local image = AssetService:CreateEditableImage({ Size = size })
	image:WritePixelsBuffer(Vector2.zero, size, pixels)
	images[name] = Content.fromObject(image)
end

local function meshOf(part: Part): EditableMesh
	local positions, normals, uvs, colors, alphas = {}, {}, {}, {}, {}
	for vertex = 1, part.vertices do
		local at = start + part.at + (vertex - 1) * 36
		local function float(index: number): number
			return buffer.readf32(bytes, at + index * 4)
		end
		local function byte(index: number): number
			return buffer.readu8(bytes, at + 32 + index)
		end
		positions[vertex] = Vector3.new(float(0), float(1), float(2))
		normals[vertex] = Vector3.new(float(3), float(4), float(5))
		uvs[vertex] = Vector2.new(float(6), float(7))
		colors[vertex] = Color3.fromRGB(byte(0), byte(1), byte(2))
		alphas[vertex] = byte(3) / 255
	end
	local mesh = AssetService:CreateEditableMesh()
	local function corners(ids: { any }): { { any } }
		local each = {}
		for triangle = 1, part.triangles do
			local at = start + part.at + part.vertices * 36 + (triangle - 1) * 12
			each[triangle] = {
				ids[buffer.readu32(bytes, at) + 1],
				ids[buffer.readu32(bytes, at + 4) + 1],
				ids[buffer.readu32(bytes, at + 8) + 1],
			}
		end
		return each
	end
	local faces = mesh:BatchAdd(Enum.MeshAttribute.Face, corners(mesh:BatchAdd(Enum.MeshAttribute.Vertex, positions)))
	mesh:BatchSetFaceAttributes(faces, corners(mesh:BatchAdd(Enum.MeshAttribute.Normal, normals)))
	mesh:BatchSetFaceAttributes(faces, corners(mesh:BatchAdd(Enum.MeshAttribute.UV, uvs)))
	-- Roblox's API dump doesn't list the alphas, which its docs do.
	local untyped: any = mesh
	local painted = untyped:BatchAdd(Enum.MeshAttribute.Color, colors, alphas)
	mesh:BatchSetFaceAttributes(faces, corners(painted))
	return mesh
end

local shown = Instance.new("Model")
shown.Name = model.name
-- A save or a playtest would keep the parts and lose their meshes, so both have to leave it out.
shown.Archivable = false
for _, part in model.parts do
	-- Roblox draws no shadow of a part whose mesh can still be edited, so the part gets a copy that can't.
	local mesh = meshOf(part)
	local result, copy = AssetService:CreateDataModelContentAsync(Content.fromObject(mesh))
	mesh:Destroy()
	if result ~= Enum.CreateContentResult.Success then
		error(`{part.name}: {result.Name}`)
	end
	local made = AssetService:CreateMeshPartAsync(copy)
	made.Name = part.name
	made.Anchored = true
	made.Color = Color3.fromRGB(part.paint[1], part.paint[2], part.paint[3])
	made.CFrame = CFrame.new(part.middle[1], part.middle[2] + model.height, part.middle[3])
	if part.surface then
		AssetService:CreateSurfaceAppearanceAsync({
			ColorMap = images[part.maps.color],
			NormalMap = images[part.maps.normal],
			RoughnessMap = images[part.maps.roughness],
			MetalnessMap = images[part.maps.metalness],
		}).Parent =
			made
	elseif part.maps.color ~= nil then
		made.TextureContent = images[part.maps.color]
	end
	made.Parent = shown
end
shown.WorldPivot = CFrame.new(0, model.height, 0)

for _, last in workspace:GetChildren() do
	local inTheWay = last:IsA("Model") and not last.Archivable and last:GetPivot() == shown.WorldPivot
	if inTheWay or (last.Name == shown.Name and not last.Archivable) then
		last:Destroy()
	end
end
shown.Parent = workspace
return "shown"
