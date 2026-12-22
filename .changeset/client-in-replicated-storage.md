---
"create-baseplate": minor
---

A folder the project file mounts as `ReplicatedStorage.Client` counts as client code: the check lets it use what only a client can, such as `UserInputService`, and refuses it what only the server has, and server code that imports it. It counted as shared, which was wrong both ways.
