# Platform profile planning

## Design principles

`dsh-geo` does not blend every platform into a single "AI standard score". The report is split into:

1. **Core**: cross-platform crawling, indexing, page structure, duplicate URLs, body content and entities;
2. **Google**: officially verifiable items for Google Search / AI features;
3. **Bing**: official items for Bing / Copilot / grounding;
4. **Baidu**: official items from the Baidu Search Resource Platform and Baiduspider;
5. **Crawler controls**: publicly documented crawler/robots controls for OpenAI, Perplexity and others.

A profile is a boundary for evidence and checks; it **does not change the Core total score**. Platform scores are displayed separately in the report, the CLI and the conversation card, and are explicitly labelled "not equal to that platform's ranking or citation result".

## Evidence grades

- `official`: explicitly stated in the platform's official documentation; may be used for hard rules;
- `advisory`: official recommendation, but not a hard threshold; suitable for warn;
- `experimental`: no public platform standard; usable only as an experimental observation; does not count toward the Core total.

Do not derive an undisclosed citation ranking formula from community GEO experience.

## Current status

| Profile | Status | Existing official sources | Current scope |
|---|---|---|---|
| Core | implemented | — | General crawling, indexing, structure, entities |
| Google | implemented | [Google AI Search guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) | Googlebot, Search technical requirements, and the GEO techniques Google says you do not need |
| Bing | implemented (v0.3.0) | [Bing Webmaster Guidelines](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a), [robots meta](https://www.bing.com/webmasters/help/robots-meta-tags-and-attributes-that-bing-supports-5198d240), [Sitemaps in AI search](https://blogs.bing.com/webmaster/July-2025/Keep-Content-Discoverable-with-Sitemaps-in-AI-Powered-Search), [AI Preferences](https://www.bing.com/webmasters/help/new-ai-preferences-2t1cc16d) | Bingbot / BingPreview reachability, page-level Bingbot directives and Copilot cache/display controls, sitemap, webmaster verification token, data-nosnippet |
| Baidu | implemented (v0.5.0) | [Baidu Search Engine Optimisation Guide 2.0](https://ziyuan.baidu.com/college/articleinfo?id=193), [Mobile Search Site Building White Paper](https://ziyuan.baidu.com/college/articleinfo?id=2315), [Resource Platform submission notes](https://ziyuan.baidu.com/college/videoinfo?id=3159) | Baiduspider, robots encoding, sitemap and site root, crawl stability, server-rendered body content, TDK, mobile viewport |
| OpenAI | implemented (v0.7.0) | [OpenAI crawlers](https://developers.openai.com/api/docs/bots) | Separate control of OAI-SearchBot and GPTBot, warning when a training policy damages search crawling |
| Perplexity | implemented (v0.7.0) | [Perplexity crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers), [how Perplexity follows robots](https://www.perplexity.ai/help-center/en/articles/10354969-how-does-perplexity-follow-robots-txt) | PerplexityBot (index) and Perplexity-User (real-time fetch) checked separately |

## Bing profile rules (implemented)

| Rule | Weight | What it checks |
|---|---|---|
| `bing.bingbot-access` | 4 | Whether Bingbot is allowed by robots.txt; whether BingPreview is blocked |
| `bing.bingbot-directives` | 2 | Whether the directives that apply to Bingbot (`meta robots`, `meta bingbot`, `X-Robots-Tag`) misuse noindex/nosnippet |
| `bing.copilot-links` | 2 | Whether `noarchive` removes the page from Chat/Copilot links, or `nocache` reduces it to URL, snippet and title; states the 2027 AI Preferences transition |
| `bing.sitemap` | 2 | Whether there is an XML sitemap that Bing can use |
| `bing.webmaster-verification` | 1 | Whether the `msvalidate.01` webmaster verification token is present (optional) |
| `bing.snippet-controls` | 1 | Whether `data-nosnippet`, which Bing supports, is used for spot snippet control (optional) |

Source code: [lib/platforms/bing.js](../lib/platforms/bing.js).

## Baidu profile rules (implemented)

Baidu has not published the criteria by which ERNIE Bot / Baidu AI Search selects citation sources, so this profile covers only its public search crawling requirements and states that fact in the `limitation` field, which both the report and the card display.

| Rule | Weight | What it checks |
|---|---|---|
| `baidu.baiduspider-access` | 4 | Whether Baiduspider is allowed by robots.txt; whether Baiduspider-render is blocked |
| `baidu.robots-ascii` | 1 | Whether robots.txt rule values contain Chinese (comments excluded) |
| `baidu.sitemap` | 2 | Whether there is an XML sitemap that can be submitted |
| `baidu.sitemap-at-root` | 1 | Whether the sitemap is located in the site root |
| `baidu.server-stability` | 2 | Whether crawling consistently returns a status below 4xx |
| `baidu.server-rendered-content` | 2 | Whether body content is output directly rather than depending on scripts |
| `baidu.title-description` | 1 | Whether the title and description in the TDK are complete |
| `baidu.mobile-friendly` | 1 | Whether a meta viewport is declared |

Source code: [lib/platforms/baidu.js](../lib/platforms/baidu.js).

## OpenAI profile rules (implemented)

| Rule | Weight | What it checks |
|---|---|---|
| `openai.searchbot-access` | 4 | Whether `OAI-SearchBot` can crawl, and whether it is named explicitly |
| `openai.searchbot-vs-training` | 2 | Whether `OAI-SearchBot` and `GPTBot` are declared separately |
| `openai.no-accidental-block` | 3 | Whether blocking training crawlers incidentally blocks search crawling |
| `openai.content-reachable` | 2 | Whether the raw HTML contains readable body content |

## Perplexity profile rules (implemented)

| Rule | Weight | What it checks |
|---|---|---|
| `perplexity.bot-access` | 4 | Whether `PerplexityBot` (index) can crawl |
| `perplexity.user-crawler` | 2 | Whether `Perplexity-User` (real-time fetch) is blocked by mistake |
| `perplexity.index-vs-fetch` | 2 | Whether the index and real-time fetch policies are consistent |
| `perplexity.content-reachable` | 2 | Whether the raw HTML contains readable body content |

Source code: [lib/platforms/openai.js](../lib/platforms/openai.js), [lib/platforms/perplexity.js](../lib/platforms/perplexity.js).

## Next steps

1. Show each platform's coverage on the result card (only the score is visible today);
2. When Search Console / Bing Webmaster / Baidu platform data is wired in later, put it in a separate "performance data" module and do not mix it into the HTML structure scoring;
3. The MCP server is an ecosystem extension; we will extend it as demand appears.
