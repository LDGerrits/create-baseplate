---
"create-baseplate": patch
---

The `write-tests` skill says which tests to keep, where it only said how to write them, so agents added one for almost every module. A new test stays only when it catches a realistic mistake that nothing else does, and one that players would notice or that touches something serious, such as saved data, purchases, or what the server must refuse. Agents show that a change works by playing it or with a throwaway test, and add a case to a test there is before they write a new one.
