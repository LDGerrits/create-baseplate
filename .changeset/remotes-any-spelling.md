---
"create-baseplate": minor
---

The check no longer misses a remote that clients can send as often as they like because of how it is written. In roblox-ts it passed `Networking.createEvent<...>().createServer({})`, remotes typed in place or taken from another interface, and a `RemoteEvent` connected by hand; in Luau, a `createRemotes` not called as `Remo.createRemotes(...)`. Where it can't tell what clients send, it says how to write it, and a comment on the line above, `trusts-client: <why>`, lets one through that its handler checks itself.
