---
name: "playground"
description: "Use when David types /playground followed by a prototype idea: sets up a ~/playground clone for it automatically and builds the prototype in his davidfromkansas/playground repo."
---

# /playground <idea>

Turn the idea after `/playground` into a working prototype in David's playground repo. Handle all setup yourself so David only has to describe the idea. Ignore the folder you were opened in.

## 1. Name it

- If no idea was given, ask for one in a single short question.
- If David mentions an existing prototype by name, use its slug and skip naming.
- Otherwise name it with the `naming` skill. If that skill isn't installed, read it from https://raw.githubusercontent.com/davidfromkansas/playground/main/skills/naming/SKILL.md. Prefer an original, suggestive name over a descriptive one, and check it doesn't match an existing folder in `app/prototypes/`.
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
- If `app/prototypes/<slug>/` already exists on main and David described a new idea, ask whether to continue that prototype or pick a new name.
- Run `npm ci` if `node_modules` is missing or `package-lock.json` changed.
- Run every later command inside `$DIR`.

## 3. Build it

- Read `$DIR/AGENTS.md` in full and follow every rule. It is the source of truth for structure, design, docs, thumbnails, checks and the PR.
- Build exactly what David described. Make sensible calls on small details and list them at the end instead of asking.
- Keep the prototype private (`"public": false`) unless David asks to publish it.

## 4. Ship it

- Run `npm run lint`, `npm run typecheck`, `npm run build`, and the thumbnails for this slug, as AGENTS.md says.
- Push the branch, open a PR, wait for the Vercel preview, and finish with the live preview URL. If deployment is blocked, say why. Do not merge unless David asks.

## Finish

Reply in a few plain lines: what was built, the preview URL, the local folder, and any choices David may want to change.