# Google generative AI search guidance cross-reference

This project treats Google Search Central's "[Optimizing for generative AI features on Google Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)" as a **normative upstream guide**, but does not present any of its recommendations as a hard ranking threshold. The page was last updated on 2026-07-10; review date: 2026-12-05.

## What Google explicitly requires or emphasises

| Google guidance point | Corresponding dsh-geo check/behaviour |
|---|---|
| Generative AI features are built on Google Search's indexing, ranking and quality systems | `disc.indexable`, `disc.robots-not-blocking-site`, `disc.googlebot-accessible`, sitemap, canonical, HTTP status |
| Pages must meet the Search technical requirements and be indexable and eligible to show a snippet | raw HTML status, noindex, robots, canonical, title/description, internal links |
| Display controls **directly limit the input to AI summaries**: `noindex`, `nosnippet`, `max-snippet`, `data-nosnippet` | the rules check noindex and title/description completeness; `data-nosnippet` is already collected (`dataNosnippetCount`) and is a candidate for a new rule |
| Content must be crawlable; large/high-frequency sites need to watch crawl budget | robots, crawl-delay, rate limiting, sitemap coverage, page fetch results |
| Create unique, non-commodity, reliable, people-first content | `cite.authority-sources`, author/date, numeric evidence, paragraph structure; the rule uses observable proxies only and does not claim to judge "the truth about content quality" |
| Organise content into paragraphs and sections to help readers read it | heading hierarchy, semantic containers, paragraph/list/table structure |
| Provide high-quality, relevant images/video where appropriate | image alt and OpenGraph checks; no visual quality judgement at present |
| JavaScript can be processed by Google, but JavaScript SEO is more complex | `parse.raw-content` explicitly flags the "non-JS citation pipeline" risk; it is not a verdict that Googlebot will necessarily fail |
| Page experience, device adaptation, latency and main-content identifiability matter | the current scan reads raw HTML only; Core Web Vitals/real rendering are listed as an explicit boundary and are not passed off as already checked |
| Reduce duplicate content and avoid wasting crawl resources | `parse.duplicate-metadata`, canonical, sitemap coverage |
| Local business/ecommerce scenarios use Business Profile, Merchant Center and feeds | the current generic engine does not connect to these accounts; entity schema/feeds serve only as optional supporting signals |

## What Google explicitly says you do not need

The following must not continue to be treated as mandatory rules for Google AI:

- **`llms.txt`/special AI files**: Google explicitly states that Search does not use them. dsh-geo still checks for it, because it may be useful for other agents/tools, but it is now `skip`/optional and does not penalise sites that lack it.
- **Splitting content for AI / chunking**: Google says you do not need to cut content into small chunks. `cite.snippet-ready` serves only as a quotability reference, and its absence no longer incurs a hard deduction.
- **Rewriting wording specifically for AI, covering every long-tail query**: Google says the system understands synonyms and general meaning. dsh-geo does not check keyword density and does not recommend manufacturing query-variant pages.
- **Inauthentic external mentions**: Google is against manipulative mentions. dsh-geo has no external-link/mention count library and does not treat external-link counts as a growth target.
- **Special schema**: Google says generative AI does not require special schema. Structured data is only checked for syntax, entities and supporting value for rich results; a missing schema is not treated as meaning the site is necessarily invisible to Google AI.

## How robots and AI crawlers are interpreted

The key point of Google's guidance is: **Google Search can crawl and index public content**. Therefore:

- blocked public entry points for `Googlebot` / `Googlebot-Image` are a high-impact problem;
- `Google-Extended` is a separate product token that only governs generative AI **outside Search** (training and Gemini/Vertex grounding); it **does not affect** AI Overviews or AI Mode, and it is not a ranking signal (see the [official documentation](https://developers.google.com/crawling/docs/google-extended));
- whether third-party agents such as GPTBot, ClaudeBot and PerplexityBot are allowed is a policy choice for the site owner, not a Google rule. dsh-geo treats them as `warn`/policy hints rather than "fail across the board";
- when `robots.txt` is unreachable, the tool follows the conservative RFC 9309 policy, stops crawling and reports the evidence;
- the `--no-robots`/private-network switch is only for local or staging environments that the site owner has explicitly authorised.

## This is still not Google Search Console data

`dsh-geo trend` and `dsh-geo diff` read the local `.dsh-geo/history/` and show the **history of the site's structural audit**, not:

- GSC clicks/impressions;
- actual impressions in AI Overviews / AI Mode;
- actual citations or rankings in Perplexity/ChatGPT/Claude;
- Google Search's final quality/ranking judgement.

Google recommends using the Generative AI performance report in Search Console to measure visibility in generative AI features. If that data is connected in future, credentials, privacy and data provenance must be designed separately, and external platform metrics must not be mixed into a deterministic HTML score.

## Conclusion

dsh-geo scoring now follows the principle that "basic Google SEO is the foundation; GEO hacks are not rules":

1. it gives an explicit finding for crawling, indexing, Googlebot, duplicate URL and readable-structure issues that Google requires or that have high impact;
2. it gives supporting suggestions or `skip` for optional items such as llms.txt, feeds, OpenGraph, schema, FAQ and summaries;
3. it never promises that the score equals a Google ranking, and never dresses up files that Google does not use as Google rules;
4. the trend output shows the effect of local repairs and does not fabricate GSC or third-party AI traffic data.
