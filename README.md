# playground

A place to turn ideas into working interactive prototypes, fast. Describe an idea, and an AI coding agent builds it, tests it, and puts it online.

**See all prototypes:** [davidfromkansas.com/playground](https://davidfromkansas.com/playground/)

## How it works

Type `/playground` followed by your idea, for example `/playground a 3D aquarium where fish swim in schools`. The agent then:

1. **Sets up** a fresh copy of this repo in `~/playground/<project-name>`.
2. **Researches** how real apps handle similar screens on Mobbin.
3. **Builds** the prototype following the house rules in [AGENTS.md](AGENTS.md): consistent design, works on phones, dark and light mode.
4. **Ships** it as a pull request with a preview link you can open on your phone. Nothing goes live until you merge it.

## What every prototype gets

- **A gallery card** with light and dark screenshots.
- **Privacy by default.** Prototypes sit behind a password until you choose to share one at a public link.
- **Analytics and monitoring** from PostHog, with no extra work: visits, clicks, heatmaps, session replays, surveys, feature flags and error tracking, all tagged by prototype.
- **Docs.** Each prototype has a `HOW_IT_WORKS.md` that explains how it's built.

## Built with

Next.js, shadcn components, UI SDK for custom interactions, Three.js for 3D, PostHog for analytics, and Vercel for hosting.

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
