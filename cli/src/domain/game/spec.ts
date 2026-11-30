import type { Language } from "../add-ons/language.ts";
import type { AddOnChoices } from "../add-ons/questions.ts";
import type { AgentTool } from "../agent-files/agent-tools.ts";
import type { Start } from "./start.ts";

/** What a game is made from. */
export interface GameSpec {
	name: string;
	language: Language;
	start: Start;
	/** The add-ons of a starter; an empty project takes none, and its choices are the defaults, unused. */
	choices: AddOnChoices;
	/** The coding agents it has settings for. */
	agents: AgentTool[];
	/** The create-baseplate that makes it. */
	version: string;
}
