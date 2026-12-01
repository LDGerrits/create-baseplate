import "./react-flags";
import { Flamework } from "@flamework/core";

// Flamework starts every controller and component in files named like these, so a new one starts by
// its file's name. Sloptor turns each glob into an import of every file it matches.
Flamework.addPathsGlob("src/**/client/*-controller.ts");
Flamework.addPathsGlob("src/**/client/*-controller.tsx");
Flamework.addPathsGlob("src/**/client/*-component.ts");

Flamework.ignite();
