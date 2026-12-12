# Changelog

## Unreleased

### Added

- Bing profile: `bing.copilot-links` (weight 2) reads `noarchive` and `nocache`
  from `meta robots`, `meta bingbot`, unscoped `X-Robots-Tag` and Bingbot-scoped
  header entries. Bing documents `noarchive` as "Do not link in Chat and
  Copilot" (fail) and `nocache` as showing only URL, snippet and title (warn);
  a page carrying both is treated as `nocache`. The repair copy states the
  transition: AI Training and AI Grounding replace both from 2027-02-01, and a
  site that wants to keep the grounding restriction must publish a page-level
  AI Grounding preference and record a temporary preference in Bing Webmaster
  Tools before 2027-03-01.
- `lib/directives.js`: one parser for page-level robots directives with bot
  scoping, shared by the Google and Bing checks.

### Changed

- `bing.bingbot-directives` now reads every directive that applies to Bingbot
  rather than matching only the raw `bingbot` meta and header text, so
  `noindex` / `nosnippet` in the generic robots meta get that platform's verdict.

## 0.17.1 — Fix: English is the default everywhere, and the copy now matches the code

Documentation, CLI output, report headings and the settings panel were written
in Chinese, which made the project unreadable to the audience it is actually
useful to. English is now the default throughout, and the Chinese README is
kept as [README.zh.md](README.zh.md), linked from both sides. No rule, weight,
threshold, argument, output field or exit code changed, so scores are
identical to 0.17.0.

### Changed

- Translated: README, all nine `docs/`, `MILESTONES.md`, `CHANGELOG.md`, every
  rule title and fix string in `lib/rules.js`, the report headings in
  `lib/report.js`, the platform limitation strings, the CLI output, and the
  settings panel.
- Kept in Chinese on purpose: the functional regular expressions that
  recognise Chinese-language sites (question headings, bylines, soft-404 copy,
  `/about`, `/contact`, `/privacy` paths) — removing them would silently stop
  those checks working on Chinese sites; the official Chinese titles of the
  Baidu source documents, cited so a claim can be checked; the `zh` locale
  dictionary and the Chinese fixtures that represent Chinese sites.

### Fixed

Copy errors found while translating, each checked against the code rather than
against the old prose:

- README quoted two grade bands that do not exist (B 75–89, C 60–74); the real
  thresholds are B ≥ 70, C ≥ 55, D ≥ 40. The Chinese README documented an
  80–89 band that neither README described, and pinned an outdated install
  version.
- README said "45 Core rules" and `locale/*.json` said "45 auditable checks";
  there are 65.
- Fixture baselines in the docs were stale (`bad-spa` 30.5, `bad-robots`
  77.4); they are 35.1 and 77.2, and `bad-entity` and `bad-preview` were
  missing entirely.
- `action.yml` declared a `report-dir` input and never used it, so setting it
  did nothing. It is now wired into the CLI call.
- The settings panel asked the dictionary for `permitPrivateTargets`, a key
  that does not exist, so the checkbox rendered as a raw identifier. It now
  reads `permitPrivate`.
- The edge-probe evidence strings joined a parenthetical caveat without a
  space (`HTTP 403(requested from…`), which was correct in Chinese because the
  original opened with a full-width bracket.
- Counted nouns now inflect, so a report says "1 image" rather than
  "1 images".
- The CLI help claimed `trend --limit` defaulted to 12 (it is 10), omitted exit
  code 4, and listed three of the five MCP tools.
- README described "Settings → GEO audit", but the panel is labelled
  "dsh-geo", and it called `url` required while the schema makes it optional.

### Notes

- Test assertions that matched Chinese output were updated to match the new
  English output; none were weakened. 175 tests pass.
- The MCP server's `serverInfo.version` had drifted to `1.0.0` since the
  server was added and is now kept in step with `package.json`.

## 0.17.0 — M4 + M5「AI can actually get in」

### Added

- `disc.ai-preview-controls` (Discoverability, weight 2, root cause
  `ai-preview`): checks whether the site blocks itself out of AI snippets with
  `nosnippet`, `max-snippet:0` or `data-nosnippet`. Google's official
  documentation states that the entry requirement for generative AI features
  is "indexed + allowed to show a snippet"
  ([AI features and your website](https://developers.google.com/search/docs/appearance/ai-features)),
  and display controls directly limit the input to AI snippets.
  - `nosnippet` / `max-snippet:0` (meta robots or `X-Robots-Tag`) → fail;
  - `data-nosnippet` in the body content → warn (protecting a sensitive
    passage locally is reasonable);
  - page `noindex` → skip, left to `disc.indexable` to settle the indexing
    problem first.
- `bad-preview` fixture: two changes only on top of `good-static` (robots meta
  and one data-nosnippet), used to prove the rule takes effect independently
  and no other rule is affected.
- `docs/OFFICIAL-GUIDANCE.md` records how each rule maps to the official
  documentation.

### Added

- `disc.ai-crawler-reachability` (Discoverability, weight 2): allowed in
  robots.txt is not the same as reachable. The scan requests the entry page
  once with each of the `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`
  and `Applebot` user agents (without following redirects) and recognises
  403/429/503 and `cf-mitigated`/bot challenge pages. The auditing machine's
  IP is not a real crawler IP, so a hard block is a fail and a challenge page
  is a warn, and the evidence carries that qualification.
- `disc.soft-404` (Discoverability, weight 2): requests one fixed non-existent
  path and distinguishes a real 404/410, a 200 "not found" page (soft 404, a
  fail), an SPA fallback (warn) and a redirect merge (warn).
- `disc.host-consistency` (Discoverability, weight 2): a preview/temporary
  domain (`*.vercel.app`, `*.pages.dev`, localhost and so on) appearing in
  canonical or the sitemap is a fail; a host different from the entry domain
  is a warn. Local/loopback audits are skipped.
- `trust.entity-id-resolves` (Entity and trust, weight 2): a `{"@id": "…"}`
  reference must resolve to a node in the site graph; a `publisher`/`founder`
  reference pointing at a node that does not exist is a fail.
- The scan artifact gains `probes` (each user agent's status, whether it was
  challenged, whether robots skipped it) and `soft404` (status and type); the
  llms.txt facts gain the size, H1 count and Content-Type.
- `manifest.llms-structure` deepened: >15 KB, multiple H1s and a wrong
  Content-Type each give a specific warning.

### Fixed

- Re-checked the crawler table against the official documentation (13 → 14):
  - added `Applebot` (Apple search, Spotlight/Siri/Safari);
    `Applebot-Extended` is still a training token;
  - the `Claude-User` description is corrected to "follows robots.txt;
    Disallow is the official way to opt out" — it previously shared the
    "usually does not follow" wording with `Perplexity-User`, which was wrong;
  - `ChatGPT-User` is reworded to the official "robots.txt rules **may** not
    apply", instead of describing it as "ignores";
  - `CCBot`, `ByteSpider` and the old `anthropic-ai` token are classified
    `unspecified`: the operators have not published the purpose or no longer
    document it, so the tool only reports them and does not claim they are
    training crawlers;
  - "takes effect in about 24 hours" is limited to OpenAI / Perplexity /
    Google (Anthropic and Apple have published no timeframe).
- Fixed the `*` group fallback: when a site did not name a crawler, it was
  previously always treated as "reachable", even when the `*` group was
  `Disallow: /`. **Effective access** is now computed with `isAllowed`, so
  when `*` closes the whole site an unnamed search crawler is correctly
  judged blocked.
- Fixed the robots `none` instruction: `none` is the official shorthand for
  `noindex, nofollow`, and previously it was neither judged non-indexable nor
  allowed to make the display-control rule skip.
- The Googlebot rule gains one piece of evidence: when Applebot is not
  declared separately it follows the Googlebot rules, so blocking Googlebot
  also affects Apple search.

### Changed

- Rule count 61 → 65, rubric raised to `geo-rubric@7`; the new weight sits in
  the Discoverability and Entity and trust dimensions, and the fixture
  baselines move with it (`bad-spa` 33.4 → 35.1, `bad-robots` 76.4 → 77.2,
  `bad-entity` 95.6 → 94.7, the last of which also gains one dangling @id
  failure).

### Notes

- The verdict is still at the "declaration layer": the tool cannot confirm
  that Google actually excludes the page because of it, and only verifies the
  controls the site declares.
- Edge probing adds a fixed 5 requests per scan (4 user agents + 1 soft-404
  path) and is under the same rate limit; `dsh-geo scan --no-edge-probes`
  turns those 5 requests off; probe results come from the auditing machine's
  IP, and whether real crawler IPs are allowed through has to be checked in
  the firewall logs.

## 0.16.1 — Fix: AI crawler classification corrected against the official documentation

### Fixed

- Re-checked `AI_CRAWLERS` against the official crawler documentation from
  OpenAI, Anthropic and Perplexity (11 → 13):
  - added `Claude-SearchBot` (search index) and `Claude-User` (user-triggered
    fetch) — previously not detected at all;
  - `ChatGPT-User` and `Perplexity-User` moved from "search crawler" to
    "user-triggered fetcher": the official documentation says they do not
    decide search inclusion, and Perplexity-User usually ignores robots.txt.
    Blocking these two used to be counted as "search crawler blocked", which
    misjudged a reasonable policy as a defect;
  - new `fetcher` role: blocking one is informational only and takes no part
    in search visibility verdicts.
- The fix suggestion for `disc.ai-crawler-policy` now follows purpose: keep
  OAI-SearchBot / Claude-SearchBot / PerplexityBot crawlable; training
  crawlers can be refused separately; robots.txt changes take effect in about
  24 hours.
- The limitation text of the Bing / OpenAI / Perplexity platform profiles now
  carries the official wording: Bing's citation data is in the AI Performance
  report in Webmaster Tools (no backend access); ChatGPT-User does not decide
  inclusion; Perplexity-User largely ignores robots.txt.

### Docs

- Added [docs/OFFICIAL-GUIDANCE.md](docs/OFFICIAL-GUIDANCE.md): a table
  mapping 8 official documents to rules, recording conclusions and sources
  such as "Google says AI features have no extra requirements",
  "Google-Extended does not affect AI Overviews" and "nosnippet limits the
  input to AI snippets".
- `docs/GOOGLE.md` gains the AI feature entry requirements and display
  controls; the README boundaries gain "it reads robots.txt only and cannot
  see WAF/CDN-layer blocking".

### Notes

- Scores can change only on sites that block `ChatGPT-User` /
  `Perplexity-User` / `Claude-User` (from a misjudged deduction to no
  deduction); other sites are unchanged.
- Candidate change: `disc.ai-preview-controls` (use `data-nosnippet` /
  `max-snippet` to judge whether a site blocks itself out of AI snippets), a
  new rule, left for the next milestone.

## 0.16.0 — M3「The entity graph: from 『is anything declared』 to 『is what is declared correct』」

### Added

- New entity graph checks (`trust` dimension, 7 points of weight in total,
  root cause `entity-graph`), filling the gap that only "is there an
  Organization schema" was checked:
  - `trust.entity-id-single`: one entity (judged by name) may have only one
    absolute `@id` site-wide; two is entity split;
  - `trust.entity-type-clash`: one `@id` may carry only one entity type; a
    company and a person sharing one `@id` makes search engines collapse two
    entities into one;
  - `trust.sameas-hygiene`: `sameAs` lists entity profile pages only; a GitHub
    repository, a paper DOI, a PyPI/npm package is a work, belongs in
    `ScholarlyArticle` / `SoftwareSourceCode`, and one appearing in `sameAs`
    is a fail with the correct form given;
  - `trust.entity-name-visible`: the `name` in JSON-LD must appear in the
    title, H1 or body content of the page that declares it; copied schema is
    caught here.
- JSON-LD extraction now also covers inline entity properties such as `author`
  / `publisher` / `founder`; otherwise an entity declared inline is invisible
  to the checks.
- New `bad-entity` fixture: five structurally sound dimensions with only the
  entity graph wrong, used to prove the four rules each take effect
  independently and nothing else is counted in.

### Changed

- Rule count 56 → 60, rubric raised to `geo-rubric@5`; the new weight all sits
  in the `trust` dimension (15 → 22), so that dimension scores slightly lower
  than in the previous version — the denominator grew, the site did not get
  worse.

### Notes

- Boundaries unchanged: it queries no Google Knowledge Graph / Wikidata, and
  does not check whether a third-party profile links back to you. The tool
  only verifies whether **your own declaration** is internally consistent, as
  the README "Known limits" section says.
- The same fixture, the same `--now` and the same version still produce
  byte-identical output.

## 0.15.1 — Fix: the repair list order did not match the score, and cross-version comparisons gave no reason

### Fixed

- The repair list is now ordered by "roughly how many points the total score
  gains once this item is fixed", highest first. 0.15.0 treated "how many
  findings one change clears" as the gain, and a count is not points: one
  metadata fix worth +1.3 sat ahead of three failures worth +7.5, while the
  CLI kept labelling itself "ordered by impact". Impact is now expressed
  directly in total-score points, so the list and the score can be checked
  against each other.
- Every fix prints "about +N points once fixed"; the root-cause table in the
  repair list gains a "total gain when fixed" column.
- The report and the tool output print two version numbers: the rubric
  (`geo-rubric@N`, decides the score) and the ordering (`sort@N`, decides only
  the order). When two scans of the same site give different lists, this is
  the only possible reason, and now it is visible.
- When the rule or scorer version differs between two scans, `diff`,
  `geo_fix_plan` and the CI baseline check all say plainly "the scores cannot
  be compared directly", instead of counting a tool upgrade as a change to the
  site; when only the ordering version differs they state "the order changes,
  the score is unaffected". When the CI baseline version does not match, the
  regression verdict is skipped and the summary says why.

### Notes

- Scores, grades and rule entries are all unchanged; only the order of the
  list changed, and why it is that order.
- The ordering rule written in 0.15.0 (count first) was wrong and is corrected
  here; `sort@2` marks this change.


## 0.15.0 — M2「After the score you know what to change first, and after the change you can prove you got it right」

### Added

- Every rule declares `effort` (`trivial` / `moderate` / `architectural`) and
  `rootCause`. Both are engineering judgement and are used **only** to order and
  group the repair list — they never enter any score.
- `geo_fix_plan` groups failures by root cause, so a report can say "one change
  clears these eight findings", and orders groups by findings-per-unit-of-effort
  before measured impact.
- `docs/WORKFLOW.md`: a complete「change → rescan → verify」walkthrough, including
  the pitfalls that make two runs incomparable.

### Fixed

- AI crawler policy is judged by what each crawler is for. A robots.txt that
  blocks training crawlers while leaving search crawlers reachable is a normal
  content decision, not a visibility defect; blocking search crawlers is what
  actually removes a site from AI answers. Found on a real site whose rules
  blocked seven training crawlers and left four search crawlers open, which the
  previous rule scored as a mistake.
- A footer link labelled "Privacy Policy" that points at `#` or at the home page
  is reported as a dead link, instead of "no privacy policy link" — the site does
  claim a policy exists.
- Entry-page counts say so (`entry page 0/64`), so they are no longer read as
  site-wide totals.
- `summarizeReport` keeps `scored`, `ruleCount` and `effort`, and the model-facing
  text prints "not evaluated (excluded from the total)" instead of a `0` that
  looks like a measured failure.
- A missing `robots.txt` now carries a note that high platform scores mean
  nothing was blocked, not that the site is optimised.

### Notes

- The repair list is now ordered cheap-first within a group. Scores, findings and
  grading are unchanged, and `--now` still makes runs byte-comparable.
- The score report and the fix plan share one ordering (`rules.js`
  `orderActions`), so the plan can no longer contradict the summary beside it.


## 0.14.0 — M1「A stranger installs it, asks one question, and gets a trustworthy answer」

This is the first release under the milestone policy in MILESTONES.md. Earlier
0.x versions shipped one feature each; that is no longer how versions are cut.

### Added

- `MILESTONES.md`: milestone definitions, what qualifies as one, and the rule
  that a tag and an npm publish require a maintainer's explicit go-ahead.
- Site resolution from the project: `package.json` `dshGeo.site`, `.dsh-geo/site.json`,
  Nginx `server_name`, Caddy site address, `CNAME`, then package metadata.
- Confidence grading. A declaration or a deployment fact is `high`; package
  metadata is `low` and the tool stops to ask instead of auditing a guess.
- `rememberSiteUrl`: once the site is known it is written to `package.json` as
  `dshGeo.site` (or `.dsh-geo/site.json` when there is no manifest), so the next
  question needs no URL.
- README: what to ask first, how to read a score, where reports land, and how to
  reach the private-target switch.

### Changed

- The audit tools no longer require a URL.
- Tool descriptions now match user phrasing in both languages and instruct the
  model to reply in the user's language.
- A project that publishes no website is a stated outcome, not a failure to
  guess: the tool says so and stops.

### Fixed

- A `package.json` homepage pointing at a code host is no longer treated as the
  site.
- Card layout: labels no longer truncate, and the bar/score columns keep their
  proportions.

### Removed

- Stale version numbers in README (were pinned at 0.2.0, eleven releases behind).


## 0.13.0 - 2026-11-29

### Changed

- The audit tools no longer require a URL. When a user asks "how does my site
  score", the site is resolved from the workspace (`.dsh-geo/site.json`,
  `package.json` homepage or repository, `CNAME`) and the source is reported in
  the result.
- When nothing resolves, the tools fail with an instruction to ask the user
  which site to audit. There is deliberately no fallback site: crawling a third
  party is not a neutral default.
- Tool descriptions now lead with the user questions the tools answer (readiness
  score, why AI cannot find the site, what to fix first) rather than with the
  mechanism, and drop the stale "45 checks" and old settings name.

### Fixed

- A `package.json` homepage pointing at a code host is no longer treated as the
  site. A GitHub repository instead derives its Pages URL; other code hosts
  resolve to nothing rather than to a wrong target.


## 0.12.0 - 2026-11-29

### Removed

- Delete `lib/profiles.js` and its test. It was the original platform evidence
  registry, superseded by `lib/platforms/*`; no production code imported it.
- Stop writing `.dsh-geo/dashboard.json`. It duplicated state already held in
  `history/`, and nothing read it after the dashboard page left Settings.
- Drop the unused `sessions` and `remote.workspaceFiles` injections from the
  client half: it no longer lists sessions or reads workspace files.

### Features

- Add `dsh-geo trend`, which derives the score trend from `history/` instead of
  a separately maintained file. Exits 4 when there is no history.


## 0.11.0 - 2026-11-29

### Features

- Add schema.org completeness checking: every typed entity is compared against
  the properties its type actually needs (`Article` needs headline/author/
  datePublished, `Product` needs name/offers, …), and the gap is named.
- Add page-type/schema matching. The inference uses observable signals only
  (URL path, cart copy, FAQ entities) and is reported as a warning, never a hard
  failure, because inference can be wrong.
- Add an optional WebMCP check (W3C Web Machine Learning CG draft): forms
  declaring `toolname`/`tooldescription` are recognised. Plain search forms
  report `skip`, not a defect.
- Rubric is now 56 checks: SEO 28, AEO 16, GEO 12.

### Notes

- Google rich-result membership is encoded separately from schema.org
  requirements, so the audit never implies a rich result it cannot verify.


## 0.10.0 - 2026-11-29

### Features

- Add the SEO / AEO / GEO pillar view. Every rule now declares one pillar, and
  the pillar scores appear in the CLI, audit report, tool result and in-chat card.
  Pillars are a second view over the same findings: they never change the Core
  total.
- Add eight checks: viewport declaration, image dimensions, lazy loading, URL
  structure, hreflang (SEO); answer-first opening, question-heading density and
  extractable term blocks (AEO).
- Rubric is now 53 checks: SEO 26, AEO 16, GEO 11.

### Notes

- `seo.hreflang` reports `skip` on single-language sites instead of penalising
  them.


## 0.9.0 - 2026-11-29

### Features

- Add `generate-llms` and `generate-faq` (CLI) plus `geo_generate_llms` and
  `geo_generate_faq` (MCP): build an llms.txt and FAQPage JSON-LD from the pages
  that were actually crawled.
- Section extraction now groups each heading with the prose and lists that
  follow it, which both generators read.

### Fixes

- The content container is now the largest `<article>`/`<main>` rather than the
  first one. A decorative card placed before the real content used to make a
  content-rich page look like a JavaScript shell (journal123.com scored 79.3
  instead of 71.9 after this fix, because the false "content depends on
  JavaScript" finding disappeared).

### Boundaries

- Both generators only extract: llms.txt sections come from real headings and
  anchors, FAQ answers are each section's own prose, and a missing meta
  description is stated rather than invented.
- A site with no question-shaped heading that has a real answer yields no FAQ
  document (exit code 4) instead of a fabricated one.
- Both outputs state that Google Search does not use llms.txt, and that Google
  restricted FAQ rich results to authoritative government and health sites in
  August 2023.


## 0.8.0 - 2026-11-29

### Features

- Add a zero-dependency MCP server (`dsh-geo mcp`, plus the `dsh-geo-mcp`
  binary) exposing `geo_scan`, `geo_fix_plan` and `geo_history` over stdio
  JSON-RPC, so MCP clients such as Cursor and Claude Code can audit a workspace
  directly.
- `geo_scan` over MCP persists reports by default, since the usual next call is
  `geo_fix_plan`, which reads the saved audit.

### Design notes

- The stdio transport is implemented directly rather than through the official
  SDK: the protocol surface used here is small, and the SDK brings ~6 MB plus
  express, hono and ajv, which conflicts with the project's auditable,
  minimal-dependency stance.
- Tool failures return `isError: true` results rather than protocol errors, so a
  model can read the reason and decide what to do next.


## 0.7.0 - 2026-11-29

### Features

- Add the OpenAI profile: `OAI-SearchBot` (search) and `GPTBot` (training) are
  checked separately, including a warning when a training-block also removes the
  site from search.
- Add the Perplexity profile: `PerplexityBot` (index) and `Perplexity-User`
  (live fetch) are checked separately, with an explicit result for the
  index-only trade-off.
- Record per-crawler robots facts (`crawlers`) in the scan artifact.

### Fixtures

- The good fixture now declares `OAI-SearchBot` and `Perplexity-User` so it
  demonstrates the separate search/training and index/fetch declarations.


## 0.6.0 - 2026-11-29

### Features

- Add `dsh-geo ci` and a bundled GitHub composite action: audit a site, compare
  it with a baseline committed in the repository, and fail the job when the
  score drops or a previously passing rule regresses.
- Emit a Markdown summary for `$GITHUB_STEP_SUMMARY`, a machine-readable JSON
  report, and optional human-readable report.
- Add example workflows for the audit job and for creating the baseline.

### Fixes

- A baseline file describing another site is reported as `different-site` and is
  never overwritten by the current run; a new baseline is written only when no
  baseline was supplied.

### Documentation

- State the readiness-versus-results boundary at the top of the README: the score
  describes crawlable structure, not rankings, traffic or AI citations.


## 0.5.0 - 2026-11-29

### Features

- Add the Baidu Search platform profile: Baiduspider and Baiduspider-render
  reachability, robots.txt encoding, XML sitemap presence and root placement,
  crawl stability, server-rendered body content, TDK completeness and mobile
  viewport. Baidu has not published how ERNIE Bot or Baidu AI Search choose cited
  pages, so the profile states that limitation and never claims to model it.
- Platform profiles now carry their `limitation` text into the report payload.


## 0.4.0 - 2026-11-29

### Changed

- Audit results now appear as a card in the transcript, under the tool call that
  produced them: score, five dimensions, platform reference scores and the top
  fixes, plus the delta against the previous scan.
- `geo_scan` and `geo_fix_plan` publish a bounded `presentationMeta` payload, so
  the card renders structured facts instead of parsing model-facing prose.
- The Settings panel now holds configuration only. The dashboard page it used to
  contain was removed along with its cross-session site guessing.
- Plugin and Settings labels use the brand name `dsh-geo` instead of a
  translated product name.


## 0.3.1 - 2026-11-29

### Fixes

- The visibility dashboard now names the audited site in its header, so it is
  clear which site the score, trend and platform results belong to.
- The settings panel states that it configures scan behaviour only and is not
  tied to any site.

### Tests

- Panel tests now render the dashboard component in loading, empty, error and
  ready states, and assert the audited site URL is displayed.


## 0.2.0 - 2026-11-29

- Published as the scoped npm package `@cobola/dsh-geo` (the unscoped `dsh-geo` name was refused by npm for being too similar to `d3-geo`).

### Features

- Add DSH `geo_scan` and `geo_fix_plan` tools.
- Add local `.dsh-geo/` reports, bounded history, scan diffs, and fix plans.
- Add the Website Visibility Audit settings section and the Visibility Dashboard.
- Add CLI commands for `scan`, `fix-plan`, `history`, and `diff`.
- Add CI threshold support with `--fail-under`.
- Add Google-aligned Core and Google evidence boundaries, with source-mapped
  Bing, Baidu, OpenAI, and Perplexity profile planning.

### Security

- Add SSRF protection, DNS/IP validation, direct connections, metadata blocking,
  redirect validation, robots.txt enforcement, rate limits, size limits, and
  workspace-local report writes.

### Documentation

- Add Apache-2.0 licensing, security policy, contribution guide, CI guide,
  Google guidance mapping, and platform profile boundaries.
- Rewrite product copy around a read-only, reproducible website visibility audit.
