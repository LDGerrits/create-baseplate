## Components

Entities live in a Jecs world (`@rbxts/jecs`): `SpinnerService` adds an entity for each part tagged `Spinner`, and runs `spinnerSystem` each frame on the entities that have `Part` and `Spin` components. Write systems as functions of the world and the time, as `spinner-system.ts` does, so a spec can run them on its own world. Tag instances in Studio, as `world/Workspace/Spinner.rbxm` does; `tests/e2e/spinner.luau` checks the spinner turns. Jecs documents its API in the comments of `node_modules/@rbxts/jecs/src/jecs.d.ts`, and in `jecs.luau` beside it.
