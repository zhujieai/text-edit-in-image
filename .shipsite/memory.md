# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2027-01-01 · SiteChrome must not mount SiteEvents: components/Layout.tsx's Header (line 192), Footer (544) and ToolFrame (578) each mount it already; a second mount in SiteChrome would double-fire page_view/event metrics. Chrome cont — why: Chrome contract says mount <SiteEvents /> once; grep of Layout.tsx on turn 10 shows three mounts in the read-only kit, so the site chrome stays free of it. (from run_fd4763e5-ab8)

## Open issues
_(none yet)_

## Lessons
- 2027-01-01 · This site has no global layout file: SiteChrome (header/footer/skip link) is mounted per page via SitePage in withLinks.tsx and LegalPages.tsx. A new page component must wrap itself in SitePage or it renders with no chro — why: The registry renders each page component directly under the App Router scaffold; chrome lives in components/site/SiteChrome.tsx and is composed in by each page wrapper (t5–t6). (from run_fd4763e5-ab8)
- 2027-01-01 · SiteChrome must not mount SiteEvents: the kit Layout already mounts it exactly once; adding it in chrome double-counts events. — why: Checked components/Layout.tsx while wiring the shell in t9 — SiteEvents is mounted by the platform layout, a second mount in SiteChrome would double-track. (from run_fd4763e5-ab8)
