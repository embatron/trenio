<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# Trenio.by — Agent Entry Point

**Trenio.by** — PWA-ready, mobile-first sports catalog for Belarus (TanStack Start + PostgreSQL). The product UI and `docs/` stay Russian. Agent rules, skills, commands, and this file stay English.

## Read first

| Priority | Document |
| --- | --- |
| 1 | [docs/TECH_SPEC.md](docs/TECH_SPEC.md) — architecture, auth, PWA, mobile-first |
| 2 | [docs/PRODUCT.md](docs/PRODUCT.md) — product & catalog |
| 3 | [docs/ACCOUNT_MODEL.md](docs/ACCOUNT_MODEL.md) — domain entities |
| 4 | [docs/README.md](docs/README.md) — routes & commands |

## Non-negotiable constraints

1. **Layout grid** — every screen shares one content grid (header, hero, cards, footer). See `.cursor/rules/layout-grid.mdc` and `TECH_SPEC.md` §7.4.
2. **Icons** — one line-icon style (`--icon-stroke`). Sport marks come from `SportIcon`. See `.cursor/rules/icons.mdc`.
3. **PWA 100%** — every UI/feature change must stay installable-app compatible (manifest, SW, offline). See `TECH_SPEC.md` §6.
4. **Mobile-first** — design for `<768px` first; touch targets ≥44px. See `TECH_SPEC.md` §7.
5. **Routes** — only `src/routes/`, never `src/pages/`.
6. **Auth boundary** — private data in `createServerFn` + middleware, not route guards alone.
7. **No `src/server/auth/`** — canonical auth path is `src/auth/`; server fns in `src/lib/auth/functions.ts`.
8. **Docs sync** — after structural changes, update relevant `docs/` files (see TECH_SPEC §12). Product docs stay Russian; this file and `.cursor/` stay English (`.cursor/rules/process-language.mdc`).
9. **Visitor city** — resolve the city with local GeoLite2 (`ip-location-api`). Do not call a hosted geo API. The `trenio_place` cookie stores the city name, not the IP. Catalog search shows that city, or `Минск` when none is known. See `.cursor/rules/visitor-place.mdc`.
10. **Breadcrumbs** — the current page crumb uses `is-current` and `aria-current="page"`. Its color is `var(--primary)`. See `.cursor/rules/breadcrumbs.mdc`.
11. **Site mail** — the public address is `trenioby@gmail.com` (`SITE_EMAIL`). Service mail uses local Postfix `sendmail` with `From: Trenio <noreply@trenio.by>` and greets as `trenio.by`. Mail for `bronxgym.by` stays on its own Postfix client. See `.cursor/rules/site-mail.mdc`.
12. **Trainer publish** — a draft stays unpublished until the trainer confirms a mailbox or a Belarus mobile. Either one is enough. The mailbox is the letter, Google, or Yandex. The mobile is the SMS code. Opening the short link does not publish it. The trainer can hide the page from the cabinet. Draft, moderation, the unclear list, and declined stay with staff and are not named in the cabinet. The admin «Аккаунт» column shows only the mailbox or the mobile that first confirmed the account, with no channel label. See `.cursor/rules/trainer-publish.mdc`.
13. **Local site** — `http://trenio.local` is `127.0.0.9`, and `/etc/hosts` also has `::1 trenio.local` so the name does not wait 5 seconds on mDNS. The launch daemon `local.loopback.alias` restores both the address and those hosts lines. Apache owns ports 80 and 8080. Vite stays on 8081. Do not stop Apache or bind the dev server to 8080. See `.cursor/rules/local-dev.mdc`.
14. **Phone account** — a confirmed Belarus mobile is a real login. A plain user with no chosen name is signed `+37529.....51`. Screens show `+375298516745` instead of the pending mailbox. The mailbox stays in the database. A real mailbox with no chosen name is signed with the part before `@` (`dasafilon`). See `.cursor/rules/phone-account.mdc`.
15. **One browser** — every Cursor chat uses the same Google Chrome through `user-playwright`. Do not open a second browser and do not close that window. See `.cursor/rules/browser.mdc`.
16. **Catalog filters** — option chips stay compact (`4px 12px`, 13px, no 44px minimum) in the sidebar, the collapsed bar, and the open panel, on every viewport. «Для ребёнка» matches children and teenagers together, from the homepage search and from the catalog filters. See `.cursor/rules/catalog-filters.mdc`.
17. **Trainer revisions** — each card keeps the last 100 snapshots of its text and fields, including photo paths. Staff see the diff on `/admin/trainers/$slug`. See `.cursor/rules/trainer-revisions.mdc`.
18. **Club revisions** — each club card keeps the last 200 snapshots. Staff see the actions and the diff in «История» on `/admin/clubs/$slug`. See `.cursor/rules/club-revisions.mdc`.
19. **Trainer blog** — a trainer writes a block document; staff publish it. Drafts are not public. Embeds stay canonical URLs, and history starts at publication. See `.cursor/rules/blog.mdc`.
20. **Header notices** — the header bell lists a new message, blog activity, and a review or card change. Each row uses the mark of that subject, and the list scrolls and loads the next page. The header has no favorites bookmark. See `.cursor/rules/notices.mdc`.
21. **Unlisted trainer** — `embatron` is the one trainer exception. The blog works like every other trainer. The message button on that account says «Написать». See `.cursor/rules/unlisted-trainer.mdc`.
22. **Shimmer** — a wait keeps the same grid. One brand wash fills empty cells and pending photos. Do not swap in a second skeleton layout. See `.cursor/rules/shimmer.mdc`.
23. **Contact forms** — a public question to the site ends on [`/about/thanks`](/about/thanks). One page, no second thank-you URL. See `.cursor/rules/contact-thanks.mdc`.
24. **Training time** — a request is one card in the existing client–trainer dialog. «Записаться» uses the same gate as «Написать». Lists are `/account/bookings`, `/me/bookings`, and `/admin/bookings`. See `.cursor/rules/messages.mdc`.
25. **Club plan** — a club account is «Базовый» or «Продвижение» from one inclusive paid-until date on the owner. That date covers every club of the account. Staff set it. The public offers, the FAQ block, and club-created trainers on the shared map and the general trainer cards follow that date. The field contract is `src/lib/clubs/entity.json`: the public card and the legal face, and a trainer is either from a club or independent. An open club uses one menu in the sidebar and the site menu: the club and its trainers. The books stay at `/me/finance` and `/admin/finance`, off that menu. See `.cursor/rules/club-plan.mdc` and `.cursor/rules/club-entity.mdc`.
26. **Trainer affiliation** — staff, the trainer, and an import create a SelfMade trainer. A club creates a club trainer with the same card fields, verified at once. `/me/trainers` keeps club-created cards and can ask an independent trainer to stand on the club page. That request starts the dialog, and the club may also send it from an open trainer–club dialog. The trainer confirms in messages. A linked independent trainer stays on the catalog and keeps their own messages and statistics. The club may read those statistics in the cabinet. On the club page every trainer card keeps «Записаться», and that booking is handled by the club. The trainer's own page still books the trainer. See `.cursor/rules/trainer-affiliation.mdc`.
27. **Cabinet tables** — every HTML table in `/me`, `/admin`, and the cabinet blog is one table: middle cells, status as a mark, 44px icon action, tooltip on hover and keyboard focus. `/admin/trainers` keeps that chrome and scrolls sideways. See `.cursor/rules/cabinet-tables.mdc`.

## Stack quick reference

- Node **22+**, `npm run dev` (Vite on 8081, public name `http://trenio.local`)
- TanStack Start + Router, React 19, Tailwind v4, shadcn/ui
- PostgreSQL via Drizzle (`npm run db:up`, `db:push`, `db:seed`)
- Roles: `user`, `trainer`, `club`, `admin`, `superadmin`

## Cursor skills (project)

| Skill | Use when |
| --- | --- |
| `.cursor/skills/trenio-feature-dev/` | New pages, routes, catalog features |
| `.cursor/skills/trenio-pwa-audit/` | PWA-related work or before finishing UI |
| `.cursor/skills/trenio-mobile-audit/` | UI/layout/responsive changes. Command: `/mobile-adapt` |
| `.cursor/skills/trenio-docs-sync/` | After tasks — sync documentation |
| `.cursor/skills/trenio-instagram-trainers/` | Import public Instagram trainer profiles into drafts, apply operator notes and an attached Threads profile, read pinned «about» and training posts through the staged text program, preserve or naturally adapt the trainer's voice, choose still photos by composition and scroll past videos, geocode the street, write each draft to the local database and the live site through `/api/sync/trainer`, and leave it unpublished. Command: `/import-instagram-trainers` |
| `.cursor/skills/trenio-send-msgs/` | Send the first Instagram outreach from the signed-in `trenioby` account. Handles, a count, and other words written with the command are the scope. With no named accounts, take the oldest drafts from the site database and send only into an empty dialog, with a different 5–10 minute pause after each send. Every other letter is two bubbles, and neighboring letters change a few words without changing the offer. `blinders` is the follow-up to the saved 40 drafts whose one outreach was never opened. Commands: `/messages`, `/send-msgs` |
| `.cursor/skills/trenio-send-comments/` | One Instagram comment from `trenioby` under a recent post of an unpublished trainer whose direct from us is still unread. The default run writes a plan and does not post. `approve` sends the saved batch of 40, at most 15 a day, between 10:00 and 21:00 Europe/Minsk. Command: `/send-comments` |
| `.cursor/skills/trenio-insta-likes/` | Watch unwatched Instagram Stories of known Trenio trainers in the home Stories tray from the signed-in `trenioby` account and like each slide that is not already liked. Only a colour ring is opened. A grey ring stays closed. Reels are out of scope. Command: `/insta-likes` |
| `.cursor/skills/trenio-send-claim/` | Send the application welcome as two messages: the public page, then that trainer's short link with a note that the link confirms the profile. Command: `/send-claim` |
| `.cursor/skills/trenio-cabinet-link/` | Confirm a trainer mailbox and issue a one-time cabinet link. Command: `/cabinet-link` |
| `.cursor/skills/trenio-send-ready/` | Send the combined Instagram letter: the catalog is being created and this trainer's page is already assembled, with the given name and that trainer's short link. Command: `/send-ready` |
| `.cursor/skills/trenio-sync-trainers/` | Copy trainer cards, catalog status, and message marks between the laptop and the live site, and copy every trainer application from the live site onto the laptop. The local `test-trener` card stays on the laptop. Command: `/sync-trainers` |
| `.cursor/skills/trenio-messages/` | Direct messages and a training-time request in that thread: who can write, composer, calendar, «Мои записи», receipts, polling. Rule: `.cursor/rules/messages.mdc` |
| `.cursor/skills/trenio-logging/` | Operational journal in `app_logs` and `trainer_journal`. Rows are kept. Command: `/logging`. Rule: `.cursor/rules/logging.mdc` |
| `.cursor/skills/trenio-trainer-revisions/` | Twelve post-images per trainer card and the staff diff. Rule: `.cursor/rules/trainer-revisions.mdc` |
| `.cursor/skills/trenio-sequential-thinking/` | Ordered pass on the sequential-thinking MCP before a large multi-step action, an analysis, or a diagnosis |
| `.cursor/skills/trenio-diagnosis/` | Diagnose a failure from `app_logs`. Command: `/diagnosis` |
| `.cursor/skills/trenio-tests/` | Unit tests plus Playwright, then recommendations. Command: `/tests` |
| `.cursor/skills/trenio-seo/` | Public-page SEO for Belarus: titles, canonical, robots, sitemap, schema.org. Subagent: `seo` |
| `.cursor/skills/trenio-ship/` | Commit feature work and refresh `docs/ARCHITECTURE.local.md`. `deploy` also updates the live site. Command: `/ship` |

## Hooks

Automatic hooks are **off**. At the end of a task, run the **`/hooks`** slash command (`.cursor/commands/hooks.md`) — layout grid, icons, PWA audit, mobile audit, docs sync. For a full phone and tablet pass over the latest UI, run **`/mobile-adapt`** (`.cursor/commands/mobile-adapt.md`). To clear the local Vite cache, restart the dev server, and confirm the stylesheet and the white header on scroll, run **`/cache-upd`** (`.cursor/commands/cache-upd.md`).
