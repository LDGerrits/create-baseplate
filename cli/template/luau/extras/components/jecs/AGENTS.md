## Components

Entities live in a Jecs world (`ReplicatedStorage.Packages.Jecs`). Declare components with their type, `Jecs.component() :: Jecs.Entity<BasePart>`, so queries and `world:get` are typed, and write systems as functions of the world and the time, so a spec can run them on a world of its own. Jecs documents its API in comments on the `World` type in `Packages/_Index/ukendio_jecs@*/jecs/src/jecs.luau`, and shows how to use it in `Packages/_Index/ukendio_jecs@*/jecs/how_to/`.
