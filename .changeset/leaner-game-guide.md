---
"create-baseplate": minor
---

A game's `AGENTS.md`, which an agent reads in every session, is shorter and says first what matters most:

- What goes wrong without a warning: a save that kicks its player, a client that can send anything, a map that hasn't arrived yet, other agents on the machine.
- A "Read first" table of which skill to read before which work.
- What to write down and where: how to work on an area in a skill, lasting decisions in `docs/internals/`, the rest in the commit.

Saved data, the state players see and remotes moved to a new skill, `save-and-sync`, which agents hear about when they first look at that code.
