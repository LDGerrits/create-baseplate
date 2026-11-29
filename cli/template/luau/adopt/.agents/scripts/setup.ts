// `mise run install`'s last step: registers Roblox Studio's MCP server with each agent tool found.
import { registerStudioMcp } from "./studio-mcp.ts";
import { canonical, mainCheckout } from "./worktree.ts";

registerStudioMcp(mainCheckout(".") ?? canonical("."));
