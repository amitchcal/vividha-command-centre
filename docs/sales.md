# Sales: Lead generation

## Daily use
1. `/sales/finder`: add the offer, sector, city and unit, then press **Find prospects** (up to 15 a time; repeat to build a list).
2. `/sales`: open each new lead, check the source link and contact, then press **Qualify** or park it.
3. Anyone who asks not to be contacted: open the business and press **Do not contact**.

## How AG-17 works
`apps/web/lib/salesFinder.ts` asks Claude (model `CLAUDE_MODEL`) with web search, at most 10 searches a run and 25 runs a day.
A business is kept only if its source page was among the pages retrieved. LinkedIn, Facebook, Instagram and Google Maps are excluded.
The server then looks for the email or phone on that page; if it is not there the contact is shown as not confirmed.
It runs after the page response, inside the route's 300 second limit (`maxDuration`).

## Needs
`ANTHROPIC_API_KEY` in Vercel, with web search enabled for the key. No other new setting.

## Personal data
Only business contacts published for enquiries, each with source and date. Tables are read by the server only (RLS, no policies).

## Tests
`npm test` covers the rules and the finder with no network (`apps/web/lib/sales.test.ts`).


## Phase 2: signals and outreach drafts (0.10.0)

**Signals.** A segment has a `signal`: `any`, `no_website` or `weak_seo`. For `no_website` a business is kept only if a retrieved public page shows a rating and no site of its own was found ("none found in searches", not proof). For `weak_seo` the system fetches the business's own site and scores it (https 10, title 10, meta description 10, one h1 10, viewport 10, canonical 5, language 5, local-business markup 10, social preview 5, image alt text 10, robots 5, sitemap 10). Score under 70 is kept; 90-plus is rejected as already well set up. Google reviews are not read; ratings come from listing pages such as Justdial, Sulekha and IndiaMART.

**Outreach.** `draftEmail` (AG-14) writes subject and body with a plain model call, no web access. Rules are in `lib/salesWriting.ts`. The signature and the "reply stop" line are added at copy time. Statuses: pending, approved, rejected, sent_by_hand. Marking sent moves the opportunity to contacted and sets the next follow-up date (3 days, then 5, then park after 7).

**Nothing is sent by the system.** The CEO copies the approved text into the brand mailbox and sends it.
