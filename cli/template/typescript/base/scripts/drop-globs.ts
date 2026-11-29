// Sloptor compiles each Flamework.addPathsGlob in the entry scripts into an import of every file it
// matches, and also lists the matches in include/flamework/globs.json, which Flamework requires as
// it loads. With the imports compiled in, nothing reads that list, and ree's Jest can't require a
// JSON module, so every spec would fail to load: the compile for the check, the tests and builds
// removes it. Studio, which forge's own compiler serves, loads it fine.
import fs from "node:fs";

fs.rmSync(process.argv[2] ?? "include/flamework/globs.json", { force: true });
