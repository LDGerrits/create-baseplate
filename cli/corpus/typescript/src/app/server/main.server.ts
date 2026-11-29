import { Flamework } from "@flamework/core";

// Flamework starts every service and component in files named like these, so a new one starts by its
// file's name. Sloptor turns each glob into an import of every file it matches.
Flamework.addPathsGlob("src/**/server/*-service.ts");
Flamework.addPathsGlob("src/**/server/*-component.ts");

Flamework.ignite();
