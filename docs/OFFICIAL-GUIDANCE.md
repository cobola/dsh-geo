# Official documentation cross-reference

This file answers one question: **for each rule, which platform said what, and where?**

A rule may only come from the platform's own public statements — not third-party tutorials, not industry rumour. Whenever you read a new official document, change this file first, then change the rule or the copy, and run the tests last.

> Last reviewed: 2026-12-12. Sources are ordered primary documentation first; second-hand analysis appears only where marked and is never used as the basis for a rule.

## Overview

| Official documentation | The rules it maps to | Verdict |
|---|---|---|
| [Google: Optimizing for generative AI features on Google Search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) | all basic SEO rules | **Consistent**: AI Overviews / AI Mode add no extra requirements; the threshold is "indexed + eligible to show a snippet" |
| [Google: AI features and your website](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) | `disc.ai-preview-controls` | **Covered (0.17.0)**: `nosnippet` / `data-nosnippet` / `max-snippet` remove content from the input to AI summaries; there is also a **site-level** switch in Search Console that the tool cannot see |
| [Google: SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) | most Discoverability / Parsability rules | **Consistent**: the rules were already based on it |
| [OpenAI Crawlers](https://developers.openai.com/api/docs/bots) | `disc.ai-crawler-policy` | **Corrected**: `ChatGPT-User` is not a search crawler |
| [Anthropic: crawler documentation](https://support.claude.com/en/articles/8896518) | `disc.ai-crawler-policy` | **Corrected**: added `Claude-SearchBot` and `Claude-User` |
| [Perplexity Crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) | `disc.ai-crawler-policy` | **Corrected**: `Perplexity-User` generally does not follow robots.txt |
| [Bing: AI Performance in Webmaster Tools](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b?topicid=9f8e7d6c) | limitation of the `bing` profile | **Boundary**: the citation data lives here; we do not access the backend |
| [Bing: New AI Preferences](https://www.bing.com/webmasters/help/new-ai-preferences-2t1cc16d) | `bing.copilot-links` | **Covered (2026-12)**: `noarchive` / `nocache` decide Copilot links today; AI Training and AI Grounding replace both from 2027-02-01, with a 2027-03-01 deadline to keep a grounding restriction |
| [Microsoft: From Discovery to Influence (AEO/GEO guide)](https://about.ads.microsoft.com/en/blog/post/april-2026/all-in-on-ai-discovery-to-influence-in-geo-part-2) | the `trust` dimension | **Aligned in direction**: credibility, consistency, verifiability; nothing machine-checkable |
| [ChatGPT Business Hub](https://openai.com/index/introducing-businesses-chatgpt/) | — | **Not included**: claiming a business profile is an external commercial action that on-site HTML cannot prove |

## Google: generative AI has no "extra optimisation checklist"

Key points from the official text (see [AI features and your website](https://developers.google.com/search/docs/appearance/ai-features)):

- the threshold for appearing in AI Overviews / AI Mode is: the page is already indexed, is allowed to be displayed as a snippet, **and the site is not excluded by the "generative AI" control in Search Console** (the latter is a site-level switch that the tool cannot read);
- there are no extra requirements and no "special AI optimisation"; no new machine-readable files are needed and no dedicated schema is needed;
- the controls that limit display **also limit the input to AI summaries**: `noindex`, `nosnippet`, `max-snippet`, `data-nosnippet`;
- AI Overviews is part of the Google Search service and is gated by ordinary Search indexing and snippet eligibility.

Therefore:

- our rules **do not invent** AI-specific requirements (no `llms.txt` requirement, no special schema requirement, no "chunking for AI" requirement), which is consistent with the official statement;
- the `llms.txt` rule stays `skip`/optional, and the copy states that Google Search does not use it.

### What `Google-Extended` actually means

Google-Extended is a **separate product token, not a crawler** (Google explicitly states that it does not run a separate Google-Extended crawler): it governs whether content is used for generative AI products outside Google Search — training future foundation models, and providing grounding for Gemini / Vertex AI.
It **does not affect** Search or AI Overviews, and it is not a ranking signal (see the [Google-Extended documentation](https://developers.google.com/crawling/docs/google-extended)).

So refusing `Google-Extended` in robots.txt is a training decision and should not be read as "giving up AI search visibility".

## OpenAI: three crawlers, three purposes

From [OpenAI Crawlers](https://developers.openai.com/api/docs/bots):

| UA | Purpose | What happens if it is blocked |
|---|---|---|
| `OAI-SearchBot` | crawls for ChatGPT search results | no longer appears in ChatGPT search answers (it may still appear as a navigational link) |
| `GPTBot` | trains foundation models | content is not used for training; unrelated to search visibility |
| `ChatGPT-User` | page visits when a user asks a question (not automatic crawling) | **does not decide** whether the page is indexed for search; the official documentation states that robots.txt rules may not apply |
| `OAI-AdsBot` | validates landing pages for ads being served | unrelated to both training and search |

Two further points feed into the rule copy: when both the search and training crawlers are allowed, OpenAI may reuse a single fetch; changes to robots.txt take effect in about **24 hours**.

## Anthropic: three crawlers

From the [Anthropic support documentation](https://support.claude.com/en/articles/8896518) (updated 2026-11-04):

| UA | Purpose | What happens if it is blocked |
|---|---|---|
| `ClaudeBot` | training | content is excluded from the training dataset |
| `Claude-SearchBot` | search index quality | the official wording is "may reduce": it may reduce visibility and accuracy |
| `Claude-User` | visits when a user asks a question | may reduce visibility in "user-initiated search" scenarios; **it follows robots.txt**, and Disallow is the opt-out mechanism the official documentation gives |

Additional facts:

- the non-standard `Crawl-delay` is supported;
- from 2026-10-30, Anthropic began honouring the machine-readable "no AI training" signal in the IETF draft;
- **opting out by IP blocking is not reliable** (it also prevents it from reading robots.txt).

What the last point means for us: the tool only reads robots.txt and cannot verify whether a WAF / IP layer is keeping these bots out — this is written into the boundaries section of the README.

## Perplexity: two crawlers

From [Perplexity Crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers):

| UA | Purpose | What happens if it is blocked |
|---|---|---|
| `PerplexityBot` | search index (not used for training) | not cited by Perplexity search |
| `Perplexity-User` | visits when a user asks a question | the official documentation explicitly states that it "generally ignores robots.txt", so Disallow is largely ineffective |

By the same token, OpenAI's wording for `ChatGPT-User` is "robots.txt rules **may** not apply", not "ignores". The three fetchers behave differently, so the tool cites each one individually in the evidence rather than applying one blanket statement.

The official documentation also gives WAF (Cloudflare / AWS) allow rules and the source of its IP ranges, and states that changes take effect in about 24 hours. These are operational actions that static HTML cannot verify, so they are only surfaced as a note in the copy.

## Bing: citation data lives in Webmaster Tools, not in the HTML

[Bing AI Performance](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b?topicid=9f8e7d6c) (public beta 2026-02-10) provides first-party data for the first time: which pages are cited by Copilot / Bing AI answers / partners, the corresponding grounding queries, and citation trends.

Our position is unchanged: **this is platform backend data; we do not access it, crawl it or score it**. The limitation of the `bing` profile already says that the citation data lives in the AI Performance report in Bing Webmaster Tools, which this tool does not access.

## Bing: NoArchive and NoCache gate Copilot links, and they are being replaced

From the [Bing robots meta documentation](https://www.bing.com/webmasters/help/robots-meta-tags-and-attributes-that-bing-supports-5198d240) and the [New AI Preferences FAQ](https://www.bing.com/webmasters/help/new-ai-preferences-2t1cc16d) (retrieved 2026-12-12):

| Directive | What Bing says it does | `bing.copilot-links` verdict |
|---|---|---|
| `noarchive` | "Do not link in Chat and Copilot"; also stops use for Microsoft AI training | fail: no Copilot link at all |
| `nocache` | "Display only URL/Snippet/Title in Chat or Copilot"; content is not used beyond that for training | warn: cited only as a reference |
| both | Bing explicitly treats the page as `nocache` | warn |
| `X-Robots-Tag: googlebot: noarchive` | Applies to Googlebot only | not read for Bing |

Microsoft [announced on 2026-10-30](https://blogs.bing.com/search/2026/10/your-content-your-choice-clearer-preferences-for-training-and-grounding/) that AI Training and AI Grounding replace NoArchive and NoCache for those uses. The new preferences are honored from **2027-02-01** as pages are crawled. A site that wants to keep a grounding restriction must publish a page-level AI Grounding preference and record a temporary preference in Bing Webmaster Tools **before 2027-03-01**; legacy tags stop being honored for training after that date, and temporary grounding preferences expire on 2027-09-30. AI Grounding cannot be set in robots.txt, and the shared training preference there uses `User-Agent: __usage_ai-training`.

Until 2027-02-01 the legacy tags still work, so the rule reports today's exclusion and the deadline instead of implying that the tag is a permanent solution. The new `ai-training:` / `ai-grounding:` meta values are not scored yet: a rule before 2027-02-01 would grade a declaration Microsoft does not honor.

## Microsoft: AEO/GEO guidance

[From Discovery to Influence](https://about.ads.microsoft.com/en/blog/post/april-2026/all-in-on-ai-discovery-to-influence-in-geo-part-2) is a marketing and data strategy document: three classes of AI system, three layers of data, credibility and consistency. Its direction is consistent with our `trust` dimension (verifiable identity, consistent content, verifiable claims), but it **adds no machine-checkable items**, so we do not add rules on its basis.

## ChatGPT Business Hub

[Businesses in ChatGPT](https://openai.com/index/introducing-businesses-chatgpt/) (public beta 2026-11) lets businesses claim a profile and manage their information. This is an external commercial action: on-site HTML cannot prove whether a profile has been claimed, so the tool does not detect or score it, and lists it only as a manual suggestion when relevant.

## Changes this review produced (2026-12-12)

- added `bing.copilot-links` (weight 2): `noarchive` is fail and `nocache` is warn, read from `meta robots`, `meta bingbot`, unscoped `X-Robots-Tag` and Bingbot-scoped header entries;
- `bing.bingbot-directives` now reads every directive that applies to Bingbot through one parser instead of matching the raw `bingbot` meta and header text, so `noindex`/`nosnippet` in the generic robots meta get the same verdict from Bing;
- `lib/directives.js` holds that parser once for the Google and Bing checks, including bot-scoped `X-Robots-Tag` entries.

## Changes from the 2026-11 review

**Rules and crawler table (0.16.1)**

- `AI_CRAWLERS` grew from 11 to 13: added `claude-searchbot` (search) and `claude-user` (fetcher);
- the role of `chatgpt-user` and `perplexity-user` changed from `search` to `fetcher`: they do not determine search indexing, and the official documentation states that Perplexity-User generally ignores robots.txt;
- added the `fetcher` role: blocking them is reported for information only and is no longer counted as "search crawler blocked", to avoid misreading a reasonable policy as a defect;
- the repair copy for `disc.ai-crawler-policy` now gives advice by purpose (keep the three search crawlers, training crawlers may be refused) and states the 24-hour delay;
- tests now cover both directions: blocking only the fetcher is a pass; blocking all three search crawlers is a fail.

**Documentation**

- `docs/GOOGLE.md`: added "the AI feature threshold is index status + snippet eligibility" and the snippet controls;
- README "known boundaries": added that the WAF / IP layer is invisible;
- this file: mapped each item to a rule.

## Apple: Applebot decides Apple search; Applebot-Extended is the training switch

From [About Applebot](https://support.apple.com/en-us/119829):

- `Applebot` is the search crawler; its data is used for Apple search surfaces such as Spotlight, Siri and Safari;
- `Applebot-Extended` is a token that **does not fetch pages**; it only determines how Apple uses content Applebot has already fetched to train models, and Apple explicitly states that it "plays no part in search ranking";
- Applebot has a special fallback: when robots.txt does not mention Applebot but does mention Googlebot, Applebot **follows the Googlebot rules**.
  So blocking Googlebot also removes the site from Apple search — this is written into the evidence for the Googlebot rule.

## Crawlers with unpublished uses outside OpenAI / Anthropic / Perplexity

The operators of `CCBot` and `ByteSpider` have not published whether their data is used for model training, and the `anthropic-ai` token no longer appears in Anthropic's current documentation. The tool classifies them as `unspecified`: it only reports that the site blocks them and **does not claim** they are "training crawlers".

## Reachability and engineering hygiene (0.17.0 addition)

These checks are based not on any one AI vendor's "optimisation advice" but on the **control surfaces and operational facts** the vendors themselves publish:

| Check | Basis |
|---|---|
| `disc.ai-crawler-reachability` | OpenAI recommends "allowing requests from the published IP ranges"; Perplexity provides WAF allow rules and documents the `cf-mitigated` behaviour; robots.txt only declares intent and does not mean the edge lets the request through |
| `disc.soft-404` | crawlers decide whether a page exists by HTTP status; a 200 "not found" page is indexed as a real page |
| `disc.host-consistency` | canonical and sitemap are the source of authoritative URLs; pointing at a preview domain credits signals to a temporary domain |
| `trust.entity-id-resolves` | the `@id` in JSON-LD is a node reference in the graph; a dangling reference cannot associate the author/publisher with the entity |

Decision boundaries: the edge probe is sent from the auditing machine's IP, so it can only prove "a rule exists for that user agent", not that real crawler IPs are also blocked; soft-404 probes a single fixed path; host consistency looks only at the hostname and does not judge whether a multi-domain policy is reasonable.

## What M4 did (0.17.0)

`disc.ai-preview-controls` (Discoverability, weight 2, root cause `ai-preview`) is implemented:

- `nosnippet` or `max-snippet:0` (from `<meta name="robots">` or `X-Robots-Tag`) is fail:
  the page explicitly asks not to show a snippet, so Google's generative AI features get no body content input;
- `data-nosnippet` in the body content is warn: protecting sensitive passages locally is reasonable; the problem arises when it covers the main body;
- when the page itself is `noindex`, the result is `skip`: fix indexing first, and display controls are not scored separately.

This is still a declaration-layer judgement: the tool cannot see whether Google actually excludes the page as a result, and only verifies the controls the site itself declares.
