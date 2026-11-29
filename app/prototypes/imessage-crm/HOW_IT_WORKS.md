# iMessage CRM

## What It Does

A light personal CRM layered over text conversations. It shows who is waiting on a reply, who you have not checked in with in a while, and keeps a circle, check-in rhythm and notes for each person.

## Architecture

```text
demo conversations (data.ts, timed relative to page load)
        |
        v
  useCrm (use-crm.ts) <----> localStorage "playground:imessage-crm:v1"
        |                     (settings + per-contact CRM records)
        v
  statusOf (crm.ts): reply | followUp | snoozed | ok
        |
        v
FilterBar -> ContactList -> ContactRow --tap--> ContactSheet -> ContactFields
                                                     |
                                    Text (sms: link) / Done / Snooze 1w
```

The prototype uses demo conversations. A browser page cannot read Messages on a Mac or iPhone, so real data would need a small Mac helper that reads `~/Library/Messages/chat.db` (with Full Disk Access) and hands conversations to the page.

## Frontend / API

- `useCrm` owns the load time (`now`), demo contacts, settings and CRM records. Conversations are rebuilt on each load, so they always look recent. CRM records persist.
- Status rules (`crm.ts`, pure):
  - **Reply**: the last text is from them, it arrived after your last Done, it is older than the reply reminder setting and younger than 14 days, and it is not a short sign-off such as "thanks!" or "😂 deal" (`isCloser`). Older unanswered texts fall through to Check in.
  - **Check in**: the last contact or Done is older than the person's check-in rhythm (or the default). A rhythm of Never turns this off.
  - **Snoozed** hides a person from both lists for a week.
- Filters: Reply, Check in, Everyone, with counts. Search covers name, handle, circle and notes. Rows sort by urgency, then recency.
- Rows leaving the current filter collapse through their full height with a grid-rows transition and fade. `motion-reduce` disables it. Hidden rows are `inert`.
- The contact sheet shows the last four texts, a status badge, Text (opens Messages through an `sms:` link), Done, and Snooze 1w, plus circle, check-in rhythm and notes. Edits save instantly.
- Settings: reply reminder (1–48 h) and default check-in (7–90 d), with Randomize and Reset. It is a right sheet on desktop and a bottom sheet below 768px.
- No API routes or network calls.

PostHog events: `imessage-crm_contact_done`, `imessage-crm_contact_snoozed` (with `circle`), `imessage-crm_reset`.

## Key Dependencies

React, shadcn Avatar, Badge, Bubble, Button, Empty, Input, Label, NativeSelect, Sheet, Slider, Textarea, ToggleGroup, Lucide icons, posthog-js.

## Component Tree

```text
IMessageCrm (page.tsx)
├── SettingsPanel
├── FilterBar
├── ContactList
│   └── ContactRow ×n
└── ContactSheet
    └── ContactFields
```

## Error Handling

Stored data is validated field by field. Malformed or unavailable storage falls back to demo records and defaults. Write failures keep changes in memory. Records for new demo contacts merge in with defaults.

## File Structure

- `page.tsx`: layout and open/filter/search state.
- `types.ts`: shared types.
- `data.ts`: demo conversations, defaults, controls and validators.
- `crm.ts`: status rules, ranking, search, time labels, Messages link.
- `use-crm.ts`: state and persistence.
- `filter-bar.tsx`, `contact-list.tsx`, `contact-row.tsx`, `contact-sheet.tsx`, `contact-fields.tsx`, `settings-panel.tsx`: UI.
