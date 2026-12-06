# Prototype Playground

Run npm commands from this repository’s root. The personal website maintains the entry link at https://davidfromkansas.com/playground/. Vercel serves the playground.

## Local setup

The owner starts work with the `/playground <idea>` skill. Its source is `skills/playground/SKILL.md`, and new names come from `skills/naming/SKILL.md`. The README has the install command. Keep both files current when the skills change. Name new prototypes with the naming skill: an original `title`, its kebab-case slug, and the plain description in `description`. Whatever folder the agent was opened in, work happens in a dedicated local clone per prototype at `~/playground/<slug>`, where `<slug>` is the prototype's kebab-case folder name.

- If `~/playground/<slug>` does not exist, clone `https://github.com/davidfromkansas/playground.git` into it.
- If it exists, confirm its `origin` is this repository and its working tree is clean before touching it. Stop and ask if either check fails. Never delete or overwrite the folder.
- Run `git fetch origin` before every session so each clone tracks the latest main. Start new work on `prototype/<slug>` from `origin/main`. When returning to an open branch, merge `origin/main` into it. When its pull request is already merged, start a fresh branch from `origin/main`.
- Run every command from inside that clone, never from the folder the agent was opened in. Run `npm ci` when `node_modules` is missing or `package-lock.json` changed.
- Each clone holds one prototype. Do not edit another prototype from it.

## Start a prototype

These steps are for web prototypes. For an iOS or iPhone app, follow Local setup, then the iOS apps section below.

1. Follow Local setup, then start on a new branch from current main. Run `npm ci` at the repository root. Install additional dependencies there only when the requested feature needs them.
2. Create `app/prototypes/<kebab-case-slug>/` with a thin `page.tsx`, `metadata.json`, and `HOW_IT_WORKS.md`. Build the requested prototype directly in code. Do not add an in-app creation button or creation API.
3. Follow every rule below. Run `npm run dev` for local development. The registry discovers folders at startup and build time. Restart development after adding a folder or editing metadata.
4. Test the real entry points at desktop width and 375px. Capture and inspect the required previews. Run the release checks, push, open a pull request, and post the working deployment URL.

## Metadata and discovery

Use this exact shape with real dates. Update `updatedAt` to the current ISO timestamp on every edit.

```json
{
  "title": "My Prototype",
  "description": "What it does",
  "tags": ["tag1"],
  "createdAt": "2026-11-19",
  "updatedAt": "2026-11-19T14:00:00Z",
  "hidden": false,
  "public": false
}
```

Hidden controls gallery visibility. Every prototype starts private. The owner must explicitly request publication of that specific slug. Generate its share image and a short, meaningful MP4 demonstration before setting `public` to true. Save them as `public/share/<slug>.jpg` and `public/share/<slug>.mp4`. Inspect both, then verify the public URL emits absolute og:image and og:video tags and serves the files. Use the same page component at `/p/<slug>`. Both unknown and private slugs must return HTTP 404 without a login redirect. Keep private thumbnails, prototype APIs, and gallery URLs behind the production gate.

Keep credentials and sensitive data out of Git. The original foundation and example are in the personal website’s public Git history.

## Documentation

Keep HOW_IT_WORKS.md current with every change. Include:
- **What It Does** in one or two sentences.
- **Architecture** with an ASCII data-flow diagram.
- **Frontend / API** with state ownership, shortcuts, responsive behavior and request/response contracts.
- **AI Usage** for any model call. Record the model ID, rationale, call location, key parameters, system prompt summary and user prompt shape.
- **Key Dependencies**, **Component Tree**, **Error Handling**, and **File Structure**.

## Structure and design

- Keep implementation in its prototype folder, except shared foundation code and dedicated server endpoints in `app/api/<slug>/`. Never import another prototype. Keep page.tsx around 60 lines. Put shared types in types.ts, constants and mock data in data.ts, and pure logic in descriptively named modules testable without React. Give each meaningful UI component its own file.
- Read the actual component source before using its props. Use installed components from components/ui and shared tokens such as bg-background, text-foreground, bg-card, bg-muted, text-muted-foreground, bg-primary and border-border. No hardcoded colors, hex values, or inline color styles. Extend semantic tokens centrally when needed.
- Use UI SDK (`@ui-sdk/react` with `@ui-sdk/core`) only for custom interactive controls that components/ui does not cover, such as drag and drop, selectable grids, steppers or custom pickers. Never hand-roll keyboard, focus, selection, dismissal or ARIA logic for those controls. Keep components/ui for everything it already covers. Install the packages the first time a prototype needs them. Follow the `ui-sdk` skill in `.claude/skills/ui-sdk/` when using it, but style with this repository's semantic tokens instead of `web.css`. When the skill and this file disagree, this file wins. UI SDK is beta, so pin the exact version you install.
- Before designing a new prototype or a major new screen, search Mobbin for two or three references to the closest real pattern when its tools are available (search_screens, search_flows or search_sections). Borrow layout, hierarchy and interaction ideas only. Never copy another product's branding, names, logos, illustrations or copy. Every rule in this file still wins. If Mobbin is unavailable or returns an error, say so in one line and continue without it.
- Start with one centered column using max-w-2xl mx-auto. Add sidebars, splits, tabs, dashboards and charts only when requested or required for the controls below. Build only what the owner asked for. Use plain badges, functional icons, and concise copy. Remove captions that repeat labels.
- Collect tunable parameters into a single panel. Define controls with a schema where practical. Include persistent settings, Reset and Randomize. Place desktop controls alongside the subject. Use a bottom sheet on mobile.
- Support 375px screens, 44×44px touch targets, and visible touch alternatives for hover actions. Use accessible icon-only buttons on mobile with labels from sm upward. Wrap code blocks. Give media modals visible previous/next or swipe controls alongside keyboard navigation.
- Design dark-first and verify light mode. Use the global theme. Never hardcode a dark class on a page. Use resolvedTheme only for behavior such as drawing a canvas or WebGL scene.
- Animate user-added or removed sections through their full opening and closing height. Use smooth deceleration without overshoot and respect prefers-reduced-motion. Inspect computed styles to verify the animations actually run.

## AI, errors and storage

Call models only from server routes and keep credentials server-side. Include explicit constraints such as maximum columns and table width in any UI-generating system prompt. Use defensive CSS as a backup. Extract the first balanced JSON object from model output, respecting escaped strings and nested braces, parse defensively, and validate its shape. Wrap API handlers in try/catch and return meaningful status codes. Document which routes a public prototype needs and expose only those explicitly authorized operations.

Wrap every localStorage read and write in try/catch. Load saved state on mount, validate the shape, and use per-prototype versioned keys. Preserve an in-memory fallback.

## Analytics and monitoring (PostHog)

PostHog is set up once in the shared foundation, so every prototype already gets page views, autocapture, web analytics, heatmaps, dead and rage clicks, web vitals, session replay (typing visible, passwords masked, canvas recorded), surveys, and client and server error tracking. Every event carries `prototype` (the slug) and `surface` (`public`, `private`, `login` or `other`). Do not initialize PostHog again or add another analytics tool.

- Only the live site sends data. The token is set for Vercel Production only, and `posthogEnabledInBrowser()` in `lib/posthog-config.ts` also skips loopback hosts. Never add the token to preview, development or local env files.
- Capture each prototype's few meaningful actions with `posthog.capture("<slug>_<action>", { ...properties })` from `posthog-js`, in snake_case, past tense, such as `fish-flock_school_spawned`. Skip actions autocapture already records, such as plain clicks.
- Use feature flags for variants worth comparing: create the flag in PostHog, then read it with `useFeatureFlagEnabled` or `useFeatureFlagVariantKey` from `@posthog/react`. Prefix flag keys with the slug. Treat a missing flag as the default experience.
- Capture handled errors with `posthog.captureException(error)` in client catch blocks and every `error.tsx`, and with `getPostHogServer()?.captureException(error)` from `lib/posthog-server.ts` in server code.
- Trace every model call with PostHog LLM analytics: install `@posthog/ai` the first time a prototype calls a model, wrap the provider client with it using `getPostHogServer()`, and pass `posthogProperties: { prototype: "<slug>" }`. Document this in HOW_IT_WORKS.md under AI Usage.
- Never put secrets, passwords or tokens in event properties.

## Images and workflow

- Cards use static light and dark images switched with CSS. Keep the missing-image fallback. A card can instead show a muted looping demo: add `public/thumbnails/<slug>.mp4` (H.264, about 960px wide, no audio, faststart, aim under 6 MB) and optionally a `public/thumbnails/<slug>-poster.webp` still (otherwise the light thumbnail is the poster); the registry sets `heroVideo`. It renders with player controls, outside the card link. Never embed prototype iframes in the gallery.
- Install Chromium with `npx playwright install chromium`, or set CHROMIUM_PATH to an installed binary. Run `npm run thumbnails -- --slug terrain-lab` for one, `npm run thumbnails -- slug-one slug-two` for several, `npm run thumbnails -- --missing` for incomplete pairs, or `npm run thumbnails` for all. The script builds and starts a disposable loopback production server and signs in with an ephemeral password.
- Mark the visual subject with data-thumbnail when useful. Capture a new prototype and regenerate both theme images after every visual change in the same commit. Global style edits require a full recapture. Open the captured images before committing.
- Run `npm run lint`, `npm run typecheck`, and `npm run build`. Verify production access with a fresh browser session. Never ship a bypass password, secret in client code, or a client-only login.
- Push the branch and open a PR. Check the build and branch preview. Finish with the preview URL so the owner can open it on a phone. State a deployment blocker if there is one. Do not present a predicted URL as live.
- When fixing a problem, add its reusable lesson here. Keep rules specific to observed failures.

## iOS apps (native, Xcode)

Use this track when the owner asks for an iOS or iPhone app. Every rule above about naming, Mobbin research, documentation, analytics, privacy and pull requests still applies; this section replaces the web-only rules (Next.js structure, components/ui, Tailwind tokens, thumbnails). iOS builds need a Mac with Xcode. An agent without a Mac can write the code but must say plainly that it could not build, run or screenshot the app.

**One-time Mac setup (owner):** install XcodeGen with `brew install xcodegen`, then copy `ios/Shared/Local.xcconfig.example` to `ios/Shared/Local.xcconfig` and set the Apple team ID. Simulator builds work without it; device, TestFlight and App Store builds need it. Agents that support MCP may also use XcodeBuildMCP (`npx -y xcodebuildmcp@latest mcp`) for builds, simulator control, taps and screenshots. The plain commands below always work.

**Create the app:** run `scripts/new-ios-app.sh <slug> "<Name>"`. It copies `ios/_template/` to `ios/<slug>/`, names the Xcode target in PascalCase, sets the bundle ID `com.davidfromkansas.playground.<slug without dashes>`, and fills in `metadata.json`. Never edit `ios/_template/` for a single app, and never edit another app's folder.

**Project files:** edit `ios/<slug>/project.yml`, never the generated `.xcodeproj` (it is gitignored). Run `xcodegen` in `ios/<slug>/` after creating the app, editing `project.yml`, or adding or removing files. Settings shared by every app live in `ios/Shared/*.xcconfig`.

**Build and run** (pick an available iPhone from `xcrun simctl list devices available iPhone`):

```bash
cd ios/<slug> && xcodegen
xcrun simctl boot "<iPhone name>" || true
xcodebuild -scheme <Target> -destination "platform=iOS Simulator,name=<iPhone name>" -derivedDataPath build build
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/<Target>.app
xcrun simctl launch booted <bundle id>
```

Fix every build error and warning you introduced. Add unit tests for pure logic when the app has any, and run them with `xcodebuild test`.

**Design:**
- SwiftUI, iOS 18 and later, iPhone first. Follow Apple's Human Interface Guidelines and prefer system components: NavigationStack, List, Form, TabView, sheets, toolbars and searchable.
- Use SF Symbols, system fonts with Dynamic Type text styles, and semantic colors such as `.primary`, `.secondary`, `Color(.systemBackground)` and the app's accent color. No hardcoded colors or fixed font sizes.
- Support light and dark mode, all Dynamic Type sizes, safe areas, VoiceOver labels on icon-only controls, 44×44pt touch targets, and Reduce Motion. Use haptics sparingly.
- Build only what the owner asked for. Keep one clear primary action per screen.
- Search Mobbin with platform `ios` for references.

**Code structure:** the `@main` app file stays thin. Put views in `Sources/Views/`, models and pure logic in `Sources/Models/`, and give each meaningful view its own file. Use `@Observable` models, keep UI state on the main actor, and use Swift concurrency instead of callbacks. Persist with SwiftData or `@AppStorage`, and handle missing or invalid saved data without crashing.

**Secrets and AI:** never put API keys or secrets in an app, since anyone can extract them. If an app needs a model call, ask the owner before adding a server route in `app/api/<slug>/` for it.

**Analytics (PostHog):** `Sources/Analytics.swift` already sets up screen views, taps, lifecycle events, session replay (typing visible, secure fields masked), crash reporting and feature flags, tagged with `prototype` and `platform: ios`. Only Release builds (TestFlight and App Store) send data; Debug builds stay silent. Add `.postHogScreenView("<Screen>")` to each main screen, record meaningful actions with `Analytics.capture("<action>", [...])`, read flags with `PostHogSDK.shared.isFeatureEnabled("<slug>-<flag>")`, and report handled errors with `PostHogSDK.shared.captureException(error)`.

**Screenshots and demo:** the gallery card and `/ios/<slug>` page use files in `public/ios-media/<slug>/`:
- Set a clean status bar first: `xcrun simctl status_bar booted override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4`.
- Capture two to four key screens in both themes. Switch with `xcrun simctl ui booted appearance light` (or `dark`), then save `xcrun simctl io booted screenshot public/ios-media/<slug>/screen-<n>-<light|dark>.png`. Screen 1 is the card image.
- Record a 10 to 20 second demo of the main interaction with `xcrun simctl io booted recordVideo --codec=h264 public/ios-media/<slug>/demo.mp4`, and stop it with Ctrl+C (SIGINT).
- Open and inspect every image and the video before committing. Recapture after visual changes.

**Ship:** open a pull request as for web prototypes. GitHub builds every iOS app on a Mac as part of the checks. Finish with the preview link to `/ios/<slug>` so the owner can see the screenshots and demo on a phone.

**TestFlight (only when the owner asks):** increase `CURRENT_PROJECT_VERSION` in `project.yml`, then from `ios/<slug>/` run:

```bash
xcodegen
xcodebuild -scheme <Target> -configuration Release -destination "generic/platform=iOS" -archivePath build/<Target>.xcarchive -allowProvisioningUpdates archive
xcodebuild -exportArchive -archivePath build/<Target>.xcarchive -exportOptionsPlist ../Shared/ExportOptions.plist -exportPath build/export -allowProvisioningUpdates
```

This needs Xcode signed in to the owner's Apple account and the team ID in `Local.xcconfig`. If the upload fails because the app doesn't exist in App Store Connect, ask the owner to create it there once with the same bundle ID, then retry. When the owner shares a public TestFlight link, put it in `metadata.json` as `testflight`.

**Metadata:** iOS apps use the same `metadata.json` shape as web prototypes plus `"testflight": ""`. `public` has no effect for iOS apps.

## Lessons

- Stage screenshot files on the same filesystem as their destination. Renaming between a system temporary directory and a mounted checkout can fail with EXDEV after successful captures.
- GitHub Pages serves static files. Deploy this repository’s root to Vercel for middleware, private assets, and API routes.
- Use the repository owner’s GitHub noreply address for agent commits when email privacy protection rejects a push.
- Continuously rendering WebGL scenes can starve the software-rendered capture browser so element screenshots time out waiting for stability. Skip rendering unchanged frames under prefers-reduced-motion, which the thumbnail script sets.
- Subjects that fetch data before drawing should set `aria-busy="true"` on their `data-thumbnail` element until drawn; the thumbnail script waits for it to clear (up to 90s) so captures don't show a loading state.
