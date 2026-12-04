// Roblox APIs that work on one side only. The lists hold only APIs the Roblox docs say are
// client-only or server-only; an API that works on both (`HttpService:JSONEncode`, `StarterGui` as a
// container) isn't listed. sides.ts keeps them out of the wrong folder.

export const CLIENT_ONLY_SERVICES = [
	"UserInputService",
	"ContextActionService",
	"GuiService",
	"HapticService",
	"VRService",
];
export const CLIENT_ONLY_MEMBERS = [
	"LocalPlayer",
	"RenderStepped",
	"BindToRenderStep",
	"UnbindFromRenderStep",
	"CurrentCamera",
	"SetCore",
	"SetCoreGuiEnabled",
	"PlayLocalSound",
];
export const SERVER_ONLY_SERVICES = [
	"DataStoreService",
	"MessagingService",
	"MemoryStoreService",
	"ServerStorage",
	"ServerScriptService",
];
export const SERVER_ONLY_MEMBERS = [
	"AwardBadge",
	"AwardBadgeAsync",
	"ProcessReceipt",
	"SetNetworkOwner",
	"LoadCharacter",
];
export const SERVER_ONLY_HTTP = ["RequestAsync", "GetAsync", "PostAsync"];

/** The side an API works on. */
export type Works = "server" | "client";

export const WHERE: Record<Works, string> = { server: "runs only on the server", client: "runs only on the client" };
export const NEXT: Record<Works, string> = {
	client: "move this into client/ and send the result through a remote",
	server: "move this into server/ and have the client ask for it through a remote",
};
