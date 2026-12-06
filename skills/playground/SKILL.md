---
name: "playground"
description: "Use when David types /playground followed by a prototype idea: sets up a ~/playground clone for it automatically and builds the prototype in his davidfromkansas/playground repo."
---

# /playground <idea>

Turn the idea after `/playground` into a working prototype in David's playground repo. Handle all setup yourself so David only has to describe the idea. Ignore the folder you were opened in.

**Pick the track first.** If the idea asks for an iOS or iPhone app, build a native SwiftUI app with Xcode (the iOS track). Otherwise build a web prototype. If it's unclear, build for the web and mention the iOS option in one line.

## 1. Name it

- If no idea was given, ask for one in a single short question.
- If David mentions an existing prototype by name, use its slug and skip naming.
- Otherwise name it with the `naming` skill. If that skill isn't installed, read it from https://raw.githubusercontent.com/davidfromkansas/playground/main/skills/naming/SKILL.md. Prefer an original, suggestive name over a descriptive one, and check it doesn't match an existing folder in `app/prototypes/` or `ios/`.
- The name becomes the `title` in `metadata.json`, its kebab-case form becomes the slug, and the plain description goes in `description`.
- Tell David the name, slug and two runners-up in one short message, then carry on without waiting.

## 2. Set up `~/playground/<slug>`

```bash
DIR=~/playground/<slug>
mkdir -p ~/playground
```

- **Folder missing:** `git clone https://github.com/davidfromkansas/playground.git "$DIR"`.
- **Folder exists:** check `git -C "$DIR" remote get-url origin` points to davidfromkansas/playground and `git -C "$DIR" status --porcelain` is empty. If either fails, stop and ask. Never delete or overwrite the folder.
- Always run `git -C "$DIR" fetch origin`.
- **Branch:**
  - New work: `git -C "$DIR" checkout -b prototype/<slug> origin/main`.
  - Returning to `prototype/<slug>` with an open PR: check it out and `git merge origin/main`.
  - Its PR is already merged (`gh pr list --head prototype/<slug> --state merged`): start a fresh branch from `origin/main` (e.g. `prototype/<slug>-2`).
- If `app/prototypes/<slug>/` or `ios/<slug>/` already exists on main and David described a new idea, ask whether to continue that prototype or pick a new name.
- Run `npm ci` if `node_modules` is missing or `package-lock.json` changed.
- Run every later command inside `$DIR`.

## 3. Build it

- Read `$DIR/AGENTS.md` in full and follow every rule. It is the source of truth for structure, design, docs, thumbnails, checks and the PR.
- Build exactly what David described. Make sensible calls on small details and list them at the end instead of asking.
- Keep the prototype private (`"public": false`) unless David asks to publish it.
- **iOS track:** follow the "iOS apps" section of AGENTS.md. First run `scripts/ios-setup.sh`, which installs anything missing and saves David's Apple team ID once; only bother David if it says to. Then create the app with `scripts/new-ios-app.sh <slug> "<Name>"`, run `xcodegen`, and build and run it in the iOS Simulator after each meaningful change. This needs a Mac with Xcode. If you aren't on one, write the code anyway and say plainly that you couldn't build it.

## 4. Ship it

- **Web:** run `npm run lint`, `npm run typecheck`, `npm run build`, and the thumbnails for this slug, as AGENTS.md says.
- **iOS:** make sure `xcodebuild` builds cleanly, capture the light and dark screenshots and the demo video into `public/ios-media/<slug>/`, and run `npm run typecheck` so the gallery picks the app up. Upload to TestFlight only if David asks.
- Push the branch, open a PR, wait for the Vercel preview, and finish with the live preview URL. If deployment is blocked, say why. Do not merge unless David asks.

## Finish

Reply in a few plain lines: what was built, the preview URL, the local folder, and any choices David may want to change. For iOS apps, also say how to open it in Xcode: `cd ~/playground/<slug>/ios/<slug> && xcodegen && open *.xcodeproj`.