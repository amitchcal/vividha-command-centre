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
