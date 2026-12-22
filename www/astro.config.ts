import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { SIDEBAR } from "./src/sidebar.ts";
import { REPOSITORY, SITE_URL } from "./src/site.ts";

export default defineConfig({
	...(SITE_URL === undefined ? {} : { site: SITE_URL }),
	integrations: [
		starlight({
			title: "Create Baseplate",
			description: "The best way to build Roblox games with AI: a new game or the one you have, in Luau or roblox-ts.",
			social: [{ icon: "github", label: "GitHub", href: REPOSITORY }],
			editLink: { baseUrl: `${REPOSITORY}/edit/main/www/` },
			sidebar: SIDEBAR.map((group) => ({ label: group.label, items: [...group.items] })),
			head: [
				{ tag: "link", attrs: { rel: "alternate", type: "text/plain", href: "/llms.txt", title: "llms.txt" } },
				{ tag: "link", attrs: { rel: "icon", href: "/favicon.png", type: "image/png", sizes: "48x48" } },
				{ tag: "link", attrs: { rel: "apple-touch-icon", href: "/apple-touch-icon.png" } },
				...(SITE_URL === undefined
					? []
					: [
							{ tag: "meta" as const, attrs: { property: "og:image", content: new URL("/og.png", SITE_URL).href } },
							{ tag: "meta" as const, attrs: { property: "og:image:width", content: "1200" } },
							{ tag: "meta" as const, attrs: { property: "og:image:height", content: "630" } },
						]),
			],
			components: {
				Head: "./src/components/Head.astro",
				PageTitle: "./src/components/PageTitle.astro",
			},
		}),
	],
});
