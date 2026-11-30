---
name: trenio-mobile-audit
description: >-
  Audits Trenio.by UI for the shared layout grid and mobile-first compliance —
  content edges, column collapse, touch targets, responsive layout, mobile
  navigation. Use when editing components, routes, styles, or auth pages in trenio.
---

# Trenio Mobile-First Audit

Mobile-first is mandatory. Primary viewport: **320–767px**.

## Reference

- Breakpoint: **768px** (`src/hooks/use-mobile.tsx`)
- Auth responsive: `src/components/auth-styles.tsx` (@media max-width 600px)
- Site chrome: `src/components/site-chrome.tsx`

## Audit checklist

### Content grid

Rule: `.cursor/rules/layout-grid.mdc`. Tokens: `src/styles.css`.

- [ ] Header logo, page title, and footer brand share one left edge
- [ ] Content box is `--layout-max` with `--layout-gutter` once (no double padding)
- [ ] Trainer catalogs (`.trainer-grid`, `.cat-grid`, `.favorites-grid`, `.sr-grid`) are 4 columns, 2 from 960px, and 1 only below 360px. Search and map lists (`.map-people`) are 2 on a phone, 1 below 360px, and 3 from 720px. Club, category, and city tiles stay 2 from 960px and 1 at 640px. Blog tiles (`.blog-grid`) are 2 when the frame is at least 460px, and 1 below that
- [ ] Route CSS does not override `grid-template-columns` on those classes
- [ ] Sidebar layout uses `.layout-with-sidebar` and stacks at 960px
- [ ] Horizontal rails (`.layout-rail`) keep the same inline inset as the header; the track does not touch the screen edge

### Layout

- [ ] No horizontal overflow on 320px (except intentional carousels)
- [ ] Single-column primary flow on mobile
- [ ] Spacing not excessive on small screens (compact sections)

### Touch & interaction

- [ ] Tap targets ≥44×44px
- [ ] `cursor: pointer` on clickable elements
- [ ] No hover-only critical actions (provide tap alternative)
- [ ] Modals/sheets usable on mobile (shadcn Sheet/Drawer)

### Navigation

- [ ] Header accessible on mobile (burger/menu if needed)
- [ ] Mega menu has mobile accordion or alternative
- [ ] Sticky elements don't hide primary content

### Forms

- [ ] Inputs full-width on mobile
- [ ] Labels visible; font-size ≥14px
- [ ] Password toggle reachable by thumb

### Tailwind

- [ ] Mobile-first classes: base = mobile, `md:` = desktop enhancement
- [ ] Avoid fixed widths that break on small screens

## Test mentally at widths

320px · 375px · 768px · 1280px

## Output format

```markdown
## Mobile Audit
- Status: PASS | NEEDS WORK
- Issues: …
- Fixes applied: …
```
