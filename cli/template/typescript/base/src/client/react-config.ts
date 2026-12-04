import ReactGlobals from "@rbxts/react-globals";
import { RunService } from "@rbxts/services";

// React reads its flags once, when it first loads, so the runtime imports this file first.
ReactGlobals.__DEV__ = RunService.IsStudio();
