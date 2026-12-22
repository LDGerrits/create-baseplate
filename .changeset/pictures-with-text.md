---
"create-baseplate": patch
---

`mise run play --help` no longer makes an agent think its pictures have no text because Studio isn't open: it says what a picture without text means. And where a picture lacks a private asset, or `mise run errors` a key, they name `mise run doc keys`, which every game has, instead of a `.env.example` an adopted one lacks.
