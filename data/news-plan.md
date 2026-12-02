# BAP news blog plan (buybap.com/news/)

Every post opens on a current, verified money headline or news event, then turns to real BAP data.
Posts live in `data/news.json`; the build turns them into `/news/<slug>/`, the `/news/` index, `/news/feed.xml` and sitemap entries.

## Rules for every post
- Each news fact has a source in `sources` (outlet, date, https link), and the wording matches the source.
- No implied endorsement: when a famous name is the hook, say BAP has no connection to them.
- Disasters: the post is about homes, risk and investors. No victims' names, no photos of people, no "storm deals" pressure. Include an "approach owners with care" note.
- Deal examples: city/ZIP, property facts, amounts owed and BAP estimates only. Never a street address or owner name.
- Pull BAP numbers the same day and set `data_asof`.
- Publish within 48 hours of the event while search interest peaks; add `"updated"` if facts change.

## Cadence
- 2 posts a week: one news/event hook (storms, local market news) and one money-headline hook (billionaires, big stocks, rates).
- 1 monthly roundup: "Distressed property this month" with BAP's new-lead counts by county.
- Each post links to 1 to 5 county pages and 2 to 3 feature pages, so the blog feeds the pages that convert.

## Hook sources to watch
- Storms and floods: National Weather Service, Weather.com, CBS/ABC/AP, Bloomberg via Claims Journal.
- Money: Forbes and Bloomberg billionaire lists, earnings (Nvidia, Tesla, Apple), Fed rate decisions, mortgage rates (Freddie Mac weekly).
- Housing: county tax sale dates, foreclosure list releases, local REIA events.

## Target keywords (picked by search intent; no keyword-volume tool is connected yet)
- Storm/flood: "[city] flooding", "[city] flood zone homes", "buying a flood damaged house", "flood disclosure Virginia".
- Local leads: "[county] tax delinquent properties", "[city] distressed properties", "[county] code violation list".
- Money hooks: "[celebrity] net worth" + "real estate", "Nvidia stock vs real estate", "where to invest instead of stocks".
- Evergreen tie-ins: "how to find motivated sellers", "wholesaling houses [city]".

## Next posts (ideas, verify facts before writing)
- Fed's December rate decision and what it means for cash buyers vs. financed buyers.
- Monthly Texas foreclosure list (first Tuesday) with BAP counts for Harris, Bexar, Dallas.
- Hampton Roads follow-up: Newport News and Hampton tax lists now in BAP.
