import { Flamework } from "@flamework/core";

Flamework.addPathsGlob("src/**/server/*-service.ts");
Flamework.addPathsGlob("src/**/server/*-component.ts");
Flamework.ignite();
