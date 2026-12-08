# playground

A place to turn ideas into working prototypes, fast: interactive web pages and native iOS apps. Describe an idea, and an AI coding agent builds it, tests it, and adds it to the gallery.

**See all prototypes:** [davidfromkansas.com/playground](https://davidfromkansas.com/playground/)

## How it works

Type `/playground` followed by your idea, for example `/playground a 3D aquarium where fish swim in schools`, or `/playground an iOS app for tracking my morning runs`. The agent then:

1. **Names** it, aiming for an original name rather than a plain description (see the [naming skill](skills/naming/SKILL.md)).
2. **Sets up** a fresh copy of this repo in `~/playground/<project-name>`.
3. **Researches** how real apps handle similar screens on Mobbin.
4. **Builds** it following the house rules in [AGENTS.md](AGENTS.md): a web prototype with consistent design that works on phones, or a SwiftUI app built and tested in the iOS Simulator.
5. **Ships** it as a pull request with a preview link you can open on your phone. Nothing goes live until you merge it.

## What every prototype gets

- **A gallery card** with light and dark screenshots. iOS apps also get a page with simulator screenshots, a demo video, and a TestFlight link when shared.
- **Privacy by default.** Prototypes sit behind a password until you choose to share one at a public link.
- **Analytics and monitoring** from PostHog, with no extra work: visits, clicks, heatmaps, session replays, surveys, feature flags and error tracking, all tagged by prototype.
- **Docs.** Each prototype has a `HOW_IT_WORKS.md` that explains how it's built.

## Built with

Next.js, shadcn components, UI SDK for custom interactions, Three.js for 3D, SwiftUI and XcodeGen for iOS apps, PostHog for analytics, and Vercel for hosting.

## Install the /playground skill

**Any coding agent** (Claude Code, Codex, Cursor, Gemini CLI, Copilot and more) — paste this in a terminal and pick your agents when asked:

```bash
npx skills@latest add davidfromkansas/playground --skill playground --skill naming -g
```

Then start a new session in your agent and ask it to use the playground skill with your idea, or type `/playground <your idea>` where slash commands are supported.

**Claude Code only, no npx** — paste this instead:

```bash
for s in playground naming; do mkdir -p ~/.claude/skills/$s && curl -fsSL https://raw.githubusercontent.com/davidfromkansas/playground/main/skills/$s/SKILL.md -o ~/.claude/skills/$s/SKILL.md; done
```

**Claude app (web or desktop)** — download [skills/playground/SKILL.md](skills/playground/SKILL.md) and [skills/naming/SKILL.md](skills/naming/SKILL.md) and upload each as a skill in Claude's settings.

To update the skill later, run the same command again.

## Plugins

- **[Snowglobe](plugins/snowglobe/README.md)**: `/splat` turns a photo, several photos or a video into a 3D Gaussian splat you can explore in the browser. Runs locally. Install in Claude Code with `/plugin marketplace add davidfromkansas/playground` then `/plugin install snowglobe@playground`.

## Set up a Mac for iOS apps

iOS apps need a Mac with Xcode. The rules live in [AGENTS.md](AGENTS.md), which most coding agents read automatically, so this works with Claude Code, Codex, Antigravity, Cursor and others. Agents running in the cloud without a Mac can write iOS code but can't build or test it.

One-time setup:

```bash
brew install xcodegen
cp ios/Shared/Local.xcconfig.example ios/Shared/Local.xcconfig   # then add your Apple team ID
```

Optional: give your agent XcodeBuildMCP so it can drive the simulator directly (build, run, tap, screenshot). For Claude Code:

```bash
claude mcp add XcodeBuildMCP -- npx -y xcodebuildmcp@latest mcp
```

Other agents can add the same server with the command `npx -y xcodebuildmcp@latest mcp` in their MCP settings. Without it, agents use Xcode's own command-line tools.

To open an app in Xcode: `cd ios/<name> && xcodegen && open *.xcodeproj`.

