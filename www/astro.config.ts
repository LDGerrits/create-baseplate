import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { SIDEBAR } from "./src/sidebar.ts";
import { REPOSITORY, SITE_URL } from "./src/site.ts";

export default defineConfig({
	...(SITE_URL === undefined ? {} : { site: SITE_URL }),
	integrations: [
		starlight({
			title: "Create Baseplate",
			description:
				"The best way to build Roblox games with AI coding agents: a new game or the one you have, in Luau or roblox-ts.",
			social: [{ icon: "github", label: "GitHub", href: REPOSITORY }],
			editLink: { baseUrl: `${REPOSITORY}/edit/main/www/` },
			sidebar: SIDEBAR.map((group) => ({ label: group.label, items: [...group.items] })),
			head: [{ tag: "link", attrs: { rel: "alternate", type: "text/plain", href: "/llms.txt", title: "llms.txt" } }],
			components: {
				Head: "./src/components/Head.astro",
			},
		}),
	],
});
