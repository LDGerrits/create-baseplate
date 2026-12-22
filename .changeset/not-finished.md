---
"create-baseplate": minor
---

A step of the check that runs out of time is reported as not finished, instead of as a failure of your code. On a busy machine a language server, the start of the game, a test or a UI story could reach its limit, and the check said it failed, often blaming a loop that wasn't there, so agents went to fix healthy code. The check now says that it didn't finish, that this says nothing about the code, and to run it again, and ends with exit code 124. A script that really loops is still a failure, with its line.

When the check outlasts the hook that runs it before an agent finishes, it goes on in the background and the agent is told so, instead of "fix it".
