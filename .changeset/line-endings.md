---
"create-baseplate": patch
---

`mise run upgrade` works in a checkout where git made the line endings CRLF, as it can on Windows in a project that adopted Baseplate. Every file Baseplate had changed came out as a clash from its first line to its last. They now merge as anywhere else, and each file keeps its line endings.
