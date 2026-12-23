export const SIDEBAR = [
	{ label: "Start here", items: ["why", "getting-started", "starter", "adopt"] },
	{ label: "Building", items: ["agents", "play", "testing", "ui", "world-and-studio"] },
	{ label: "Shipping", items: ["publishing", "updating", "keys"] },
	{ label: "Reference", items: ["cli", "faq", "troubleshooting"] },
] as const satisfies readonly { label: string; items: readonly string[] }[];
