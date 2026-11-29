import type { Language } from "../add-ons/language.ts";
import type { AddOnChoices } from "../add-ons/questions.ts";
import type { AgentTool } from "../agent-files/agent-tools.ts";

/** What a game is made from. */
export interface GameSpec {
	name: string;
	language: Language;
	choices: AddOnChoices;
	/** The coding agents it has settings for. */
	agents: AgentTool[];
	/** The create-baseplate that makes it. */
	version: string;
}
