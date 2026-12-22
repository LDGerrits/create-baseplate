---
"create-baseplate": minor
---

A save checks itself: after `world/` is written, the map is built again from it and compared with what Studio saved, and anything missing or different is named while Studio still has it. Two instances whose names differ only in capitals are refused with their names, where the save used to drop the whole folder without a word, and an infinite number in an attribute no longer leaves a file that blocks every later save. When Studio opened without connecting, `mise run save` takes what Studio itself last saved.
