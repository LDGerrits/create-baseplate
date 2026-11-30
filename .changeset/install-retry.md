---
"create-baseplate": patch
---

Creating or adopting a game runs a tool or package install again, up to twice, when it fails the way a bad download does (a file that fails its checksum, a dropped connection, a failed attestation lookup), after deleting the bad download, instead of stopping on a network hiccup.
