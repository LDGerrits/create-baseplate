import type { Language } from "../add-ons/language.ts";
import type { AddOnChoices } from "../add-ons/questions.ts";
import type { AgentTool } from "../agent-files/agent-tools.ts";
import type { Start } from "./start.ts";

export interface GameSpec {
	name: string;
	language: Language;
	start: Start;
	choices: AddOnChoices;
	agents: AgentTool[];
	version: string;
}
