---
"create-baseplate": minor
---

A game can turn off the check's convention rules in `package.json`'s `baseplate.rules`: `layers`, `naming`, `startByName`, `specs`, `stories` and `e2e`. Each failure names its rule, an unknown name fails the check, the check's last line lists the rules that are off, and the guard hook stops an agent from turning one off. The safety rules always run.
