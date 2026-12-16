---
"create-baseplate": patch
---

The hooks work in more places and say less that isn't so. In TypeScript games the edit hook reads Sloptor 3's type errors again, lists errors in other files apart from yours, checks your Luau files and tells the agent when ESLint rewrote what it wrote. In a new clone or worktree the hooks install the packages first instead of crashing, and the commit hook finds mise when your git client's PATH lacks it. The stop hook no longer blocks every turn when the project was already failing, and keeps sending the agent back while it is fixing. Claude Code's PowerShell tool on Windows gets the guard and the edit hook, Codex's hooks run on Windows, Cursor's agent now sees the edit hook's problems, and Copilot runs each hook once. The edit hook leaves alone what `git pull` or `git checkout` brings in, and the commit hook leaves alone files the check doesn't format.
