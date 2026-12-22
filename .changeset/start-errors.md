---
"create-baseplate": patch
---

In a roblox-ts game, the check reads the `Flamework.addPathsGlob` and `addPaths` calls in your entry scripts to find a service or controller that never starts, instead of assuming the starter's file names. It now catches one those patterns miss, such as a controller in a `.tsx` file.
