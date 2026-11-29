# playground

**See all prototypes:** [davidfromkansas.com/playground](https://davidfromkansas.com/playground/)

## Install the /playground skill

**Any coding agent** (Claude Code, Codex, Cursor, Gemini CLI, Copilot and more) — paste this in a terminal and pick your agents when asked:

```bash
npx skills@latest add davidfromkansas/playground --skill playground -g
```

Then start a new session in your agent and ask it to use the playground skill with your idea, or type `/playground <your idea>` where slash commands are supported.

**Claude Code only, no npx** — paste this instead:

```bash
mkdir -p ~/.claude/skills/playground && curl -fsSL https://raw.githubusercontent.com/davidfromkansas/playground/main/skills/playground/SKILL.md -o ~/.claude/skills/playground/SKILL.md
```

**Claude app (web or desktop)** — download [skills/playground/SKILL.md](skills/playground/SKILL.md) and upload it as a skill in Claude's settings.

To update the skill later, run the same command again.
