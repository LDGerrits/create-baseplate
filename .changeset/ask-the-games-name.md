---
"create-baseplate": patch
---

The first question is now "What's your game called?", and no longer explains `.`. When you run it in an empty folder (or a fresh clone) it first asks whether to create the game there, named after the folder. A folder that already has files in it no longer ends the prompt: it offers a new folder inside it, or another name. Without a terminal it still refuses, and the message gives the command that creates the game in a new folder inside it.
