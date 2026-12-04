import ReactGlobals from "@rbxts/react-globals";
import { RunService } from "@rbxts/services";

ReactGlobals.__DEV__ = RunService.IsStudio();
