import ReactGlobals from "@rbxts/react-globals";
import { RunService } from "@rbxts/services";

// React reads these once, when it first loads, so main.client.ts imports this file before anything
// that loads React. In Studio React checks more and warns more; in the live game it runs lean.
ReactGlobals.__DEV__ = RunService.IsStudio();
