# dsh-geo

**Help search engines — and AI answer engines — find, read, and quote your site.**

> Apache-2.0 · [latest version on npm](https://www.npmjs.com/package/@cobola/dsh-geo) · nothing is uploaded

[![npm](https://img.shields.io/npm/v/@cobola/dsh-geo)](https://www.npmjs.com/package/@cobola/dsh-geo)
[![license](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![GitHub release](https://img.shields.io/github/v/release/cobola/dsh-geo)](https://github.com/cobola/dsh-geo/releases)

[中文说明](README.zh.md)

`dsh-geo` is a read-only, reproducible audit of the parts of a site that decide whether search engines and AI answer engines can discover it, parse it, and cite it. It reads the raw HTML your server actually returns, along with robots.txt, sitemaps, and structured data. Then it scores what it finds, shows the evidence behind every finding, and hands you a repair list ordered by how much each fix is worth. Ship the fixes, run it again, and the same rules tell you whether the repairs worked.

> **It measures readiness, not results.**
> The score answers one question: is the structure ready to be crawled, parsed, and quoted? It does not answer where you rank or whether an AI assistant has cited you. For those, read Google Search Console, Bing Webmaster Tools, or Baidu's Search Resource Platform. Any claim that a structural score predicts rankings is not what this tool is about.

It is built for the people who own the outcome: product and content leads who run a marketing site, docs site, or data product; SEO and GEO consultants; and developers who would rather gate this in CI than audit by hand. The tool makes no promises about rankings and does not guess at anyone's ranking algorithm. It reports only what can be verified from your site and from public platform documentation.

## The repair list tells you what to fix first

`geo_fix_plan` does more than list failures. It answers **what should I change first**.

Ordering has one criterion you can check: **how much will this fix move the total score?** That number comes from the rule weight divided by the dimension's scoring weight, times the dimension weight — partial passes count half. Every item in the plan prints it, and the items add up to your current score.

Items with the same expected gain are then ordered by two tiebreakers:

1. **Cheaper first** — `a few lines` / `template or content` / `architecture`.
2. **Same root cause stays together** — fixes that share a cause sit next to each other, so clearing one clears a batch.

```text
Root cause                              Items   Total gain   Effort
Content shape (Q&A, summary, numbers)      8       +9.4      template or content
Metadata (title, description, dates)       4       +6.1      a few lines
Server rendering (is the body sent?)       2       +3.2      architecture
```

**Effort and root cause are engineering judgement and never affect the score.** They only break ties; the evidence and acceptance criteria for each item come from the actual crawl. That keeps the score reproducible and the ordering auditable line by line.

Two findings show up constantly: `parse.raw-content` and `parse.pages-with-content` drag down parsability, citability, and the machine manifest at the same time. The plan groups those failures so you can see that fixing one thing repairs several.

### Why two runs can differ

Output prints two version numbers: `geo-rubric@N` (the rules, which determine the score) and `sort@N` (the ordering, which only determines list order). If two runs used different versions, `diff` says so outright — "the score difference cannot be attributed entirely to site changes", or "the order of the repair list changes, the score is unaffected" — instead of passing off a change in the tool as a change in your site.

## Reading a score

| Grade | What it means | What to do |
|---|---|---|
| A+ (90+) | Structurally sound | Clear the remaining `partial` items |
| A / B (70–89) | Crawlable and understandable, but citability usually still has clear gaps | Start with the failures in the citability dimension |
| C (55–69) | Structural problems that directly hurt AI retrieval | Fix the `fail` items first, especially body-not-rendered and robots blocks |
| D / F (<55) | Retrieval or citation is likely to break | Work the repair list from item 1 |

Three things people misread:

- **Platform scores are not part of the total.** Bing, Baidu, OpenAI, and Perplexity each get their own reference score. Their failures never count toward the Core total.
- **SEO / AEO / GEO are three views of the same rules**, not a second scoring system. They overlap in subject matter, but each rule belongs to exactly one pillar.
- **A `partial` pass counts half.** It means "present but incomplete", not "missing".

## Local and staging sites

By default only public http(s) targets are allowed. Loopback, private, and cloud-metadata addresses are rejected — that is SSRF protection, not a limit on you. To audit `localhost`, `127.0.0.1`, or an internal staging host:

1. Open **Settings → dsh-geo**.
2. Turn on **Allow local/private targets**.
3. Run the scan with `allow_private: true`.

Cloud-metadata addresses (`169.254.169.254` and friends) are rejected even with the switch on.

## Versions and milestones

Releases follow milestones. A milestone is a complete, usable set of capabilities; point releases inside it only carry bug fixes, copy changes, and dependency bumps.

```text
0.M.0   milestone (a complete set of capabilities)
0.M.N   point release inside that milestone
```

See [MILESTONES.md](MILESTONES.md) for what each release contains and who decides when to ship.

## First thing to ask after installing

Install the plugin, restart DSH, open a session inside **the project that publishes your site**, and just ask:

```text
How does my site score for GEO?
```

It works out which live site the project maps to on its own, then returns a report with evidence.

- Nginx config, a `CNAME` file, or a site you have declared before → it uses that directly.
- Only a hint from `package.json` → **it asks you to confirm first and does not scan**.
- A project that publishes nothing (a library, a CLI, a plugin) → it tells you there is nothing to audit.

**It will never pick a site and start crawling.** To audit something else, give it the URL.

## Usage

No commands to memorise. Ask in plain language:

```text
How does my site score for GEO?
What do I change so AI search can find us?
Why is AI search ignoring us?
Check the site structure before we ship.
```

You do not need to supply a URL when you mean your own site. The tool resolves it from the workspace:

| Source | Notes |
|---|---|
| `.dsh-geo/site.json` | Explicit declaration, highest priority. Write `{"url": "https://example.com/"}` |
| `package.json` `homepage` | Used when it is not a code-hosting URL |
| `package.json` `repository` | A GitHub repo resolves to `<owner>.github.io/<repo>/` |
| `CNAME` | Custom domain for GitHub Pages |

When resolution succeeds, the result states **which source it used**, so you can correct it. When resolution fails, it **asks instead of guessing** — it will never pick a site on its own.

Auditing a different site is just a URL away:

```text
Audit https://some-site.com
```

> Make sure you have permission before auditing a site you do not own. The tool honours robots.txt, rate-limits, and page limits by default, but responsibility rests with the caller.

## What you get

| Entry point | What it does |
|---|---|
| `geo_scan` (DSH tool) | Crawls and scores a site, writes the report to `.dsh-geo/`, diffs it against the previous run, and shows the result as a card in the conversation |
| In-conversation result card | After a `geo_scan` / `geo_fix_plan` call, the score, five dimensions, platform reference scores, and top fixes appear right in the chat — no second window |
| `geo_fix_plan` (DSH tool) | Turns the latest report (or a named one) into a repair list ordered by expected gain |
| **Settings → dsh-geo** (panel) | Page budget, robots policy, rate limit, timeout, size cap, report directory, private-target switch |
| CLI (`dsh-geo`) | `scan` / `ci` / `mcp` / `generate-llms` / `generate-faq` / `fix-plan` / `history` / `trend` / `diff` |
| MCP server | `npx -y @cobola/dsh-geo mcp` — callable from Cursor, Claude Code, and other MCP clients |

Reports always land in `.dsh-geo/` inside the session workspace. They can contain excerpts of page text, so review them before uploading CI artifacts:

```
.dsh-geo/
  latest.json                 Full output of the most recent run (scan + score + diff)
  history/<scannedAt>.json    One file per run, last 50 kept (trend reads from here)
  report.md                   Human-readable summary
  fix-plan.md / fix-plan.json Latest repair list (Markdown + machine-readable)
```

Same site, same config, same rubric version, and same reference time (`--now`, or the tool's `now` parameter) produce the same output and the same score — which is what makes a re-scan attributable to your code change.

## Install

### As a plugin, from the plugin index

This repository ships a plugin index you can add directly in DSH:

```text
https://cobola.github.io/dsh-geo/index.json
```

1. **Plugins → Experimental plugins → Custom plugin indexes** to open Discover.
2. **Discover → Add index source** and paste the URL above.
3. Click **Install** on the dsh-geo card.

This installs the latest `@cobola/dsh-geo` from npm and registers the plugin bundle. Pin a version by writing `@cobola/dsh-geo@0.17.0`.

### From npm (command line)

```sh
npm install -g @cobola/dsh-geo
dsh-geo --version
```

### From a local checkout

Recommended when you use it as a DSH plugin, so you are always running the code in front of you:

```sh
git clone https://github.com/cobola/dsh-geo.git
cd dsh-geo
npm install          # the only runtime dependency is @deepseek-ai/schemastery
```

Then either **Plugins → Add plugin** and pick this directory, or call `plugin_manager` with `install_bundle` and the directory's absolute path.

After installing:

1. Check the defaults in **Settings → dsh-geo**, especially **Allow local/private targets** (off by default).
2. Open a new session and have the agent run `geo_scan` once.
3. If the install succeeded but the tool is missing, restart DSH — replaced JS modules are only loaded on restart.

## From scan to verified fix

State the goal and let the agent work:

> Audit https://journal123.com. Don't change any code yet.

The agent calls `geo_scan` and comes back with a five-dimension structural score, the evidence behind it, and the highest-impact fixes. The scan is read-only; nothing on the site changes.

Then:

> Generate the repair list, then work through it.

The agent calls `geo_fix_plan`, which writes `.dsh-geo/fix-plan.md`. You or your existing pipeline change templates, response headers, robots, or schema, then run one more scan:

- the output carries a `comparison`: total score change, fixed rules, regressions, and what still fails;
- `report.md` and `latest.json` are updated together;
- regressions are called out explicitly, so you do not fix one thing and quietly break another.

`geo_scan` parameters:

- `url` — absolute http(s) URL of the entry page. Omit it when the user means "my site": the tool then resolves the site from the workspace and reports which source it used.
- `max_pages` — page budget for this run (1–50). Defaults to the panel value.
- `now` — ISO timestamp used only for freshness checks. **Reuse the first run's value** to separate code changes from the passage of time.
- `allow_private` — audit a local or private target. Requires `permitPrivateTargets` in the panel, otherwise the call is refused.
- `save` — defaults to `true`. Set `false` to return results without writing to `.dsh-geo/`.

## Settings panel

**Settings → dsh-geo** reads and writes the plugin config. Changes take effect immediately; no restart needed.

| Field | Default | Notes |
|---|---|---|
| Page budget | 6 | 1–50. Depth only. |
| Respect robots.txt | on | Turning it off is only appropriate for sites you own. Checked on every request and every redirect hop. |
| Per-host interval | 250 ms | 0–60000. A `Crawl-delay` in robots.txt can only raise this (capped at 5 s). |
| Request timeout | 10000 ms | Overall deadline per request, including a slow body. |
| Response size cap | 1.5 MB | Larger responses are truncated and marked `truncated`. |
| Report directory | `.dsh-geo` | Must stay inside `.dsh-geo/`; anything else is refused. |
| Allow local/private targets | off | Two-key switch: turning it on still requires `allow_private` per call. |

## What it checks

### Core: five weighted dimensions

| Dimension | Weight | Question it answers |
|---|---|---|
| Discoverability | 25 | Can crawlers find, fetch, and index the page? |
| Parsability | 20 | Are the body and structure readable without running JavaScript? |
| Citability | 25 | Is the content shaped so an LLM can quote it directly? |
| Entity and trust | 15 | Can the site's identity be verified? (HTTPS, organisation entity, `@id`/`sameAs`, contact details, security headers) |
| Machine manifest | 15 | `llms.txt`, structured data, OpenGraph, feed, `Link` hints |

65 auditable checks (16 / 17 / 12 / 12 / 8 across the five dimensions), normalised by weight within each dimension. `pass` counts 1, `warn` counts 0.5, `fail` counts 0, and `skip` leaves the denominator so an irrelevant check cannot cost you points. The total is the weighted average of the five dimensions. Every rule, threshold, and repair suggestion is in **[docs/RULES.md](docs/RULES.md)**, generated from `lib/rules.js`.

The same 65 rules are also grouped into three pillars for a second view: SEO 30, AEO 16, GEO 19.

### Content generators (optional)

```sh
dsh-geo generate-llms https://journal123.com --out llms.txt
dsh-geo generate-faq  https://journal123.com --out faq.json
```

Both **extract only from pages that were actually crawled**. `llms.txt` sections come from real headings and anchors; FAQ answers are each section's own prose. If the site has no question-shaped heading with a real answer, no FAQ is produced and the command exits `4`.

Two platform facts worth stating outright, and both are written into the generated files:

- **Google Search does not use `llms.txt`.** It serves other agents and tools.
- **Google limited FAQ rich results to authoritative government and health sites in August 2023.** Most sites can no longer get them. The markup stays valid, but it is no longer a rich-result opportunity.

Details in [docs/GENERATORS.md](docs/GENERATORS.md).

### Platform profiles: scored separately, never in the Core total

| Profile | Status | What it covers |
|---|---|---|
| Google | Implemented (defines the Core boundary) | Googlebot, Search technical requirements, and the GEO tactics Google explicitly says it does not need |
| Bing / Copilot | Implemented | Bingbot / BingPreview reachability, page-level bingbot directives, sitemap, webmaster verification, `data-nosnippet` |
| Baidu | Implemented | Baiduspider and Baiduspider-render reachability, robots encoding, sitemap and root placement, crawl stability, server-rendered body, TDK, mobile viewport. Baidu's AI citation criteria are not public |
| OpenAI / ChatGPT | Implemented | `OAI-SearchBot` and `GPTBot` checked separately, including a warning when a training policy accidentally blocks search |
| Perplexity | Implemented | `PerplexityBot` (indexing) and `Perplexity-User` (live fetch) checked separately |

Platform scores appear separately in reports, the CLI, and the conversation card. They **never** count toward the Core total, and they are not a statement about ranking or citations on any platform. Rules and official sources: [docs/PROFILES.md](docs/PROFILES.md). The Google boundary is in [docs/GOOGLE.md](docs/GOOGLE.md).

Fixture baselines (reference time `2026-06-15T00:00:00Z`, locked by tests):

| Fixture | Total | Grade | What it demonstrates |
|---|---|---|---|
| `good-static` | 100.0 | A+ | All five dimensions pass — a perfect score is reachable |
| `bad-spa` | 35.1 | F | Body lives only in JavaScript; the crawler sees an empty shell |
| `bad-robots` | 77.2 | B | Content is readable; blocking third-party AI crawlers raises a warning, but Googlebot still gets through |
| `bad-entity` | 94.7 | A+ | Structurally sound, but the entity graph is wrong: split `@id`s, a type collision, work URLs in `sameAs`, a name the page never shows |
| `bad-preview` | 98.6 | A+ | Structurally sound, but the entry page opts out of snippets with `nosnippet` + `max-snippet:0` + `data-nosnippet` |

## CLI

```sh
# Audit without writing anything
dsh-geo scan https://journal123.com

# Audit, save, and diff against the previous run
dsh-geo scan https://journal123.com --save --now 2026-06-15T00:00:00Z

# Build a repair list from .dsh-geo/latest.json
dsh-geo fix-plan

# History and comparison
dsh-geo history
dsh-geo trend                                    # score trend over recent runs
dsh-geo diff .dsh-geo/history/<before>.json .dsh-geo/latest.json

# CI: exit 3 when the score falls below the threshold
dsh-geo scan https://journal123.com --save --fail-under 80
```

`scan --json` prints `{ scan, score }`; with `--save` it also includes `saved` and `diff`. Two runs of the same site with the same `--now` are byte-identical.

Exit codes: `0` success, `1` runtime error, `2` usage error, `3` below `--fail-under`, `4` no FAQ could be generated.

## CI: turn structural quality into a gate

```sh
# Once: produce a baseline you can commit
dsh-geo ci https://journal123.com --now 2026-11-29T00:00:00Z --write-baseline geo-baseline.json

# After that: compare against it and fail the job on regressions
dsh-geo ci https://journal123.com \
  --baseline geo-baseline.json \
  --fail-on-regression \
  --fail-under 60 \
  --now 2026-11-29T00:00:00Z \
  --json-file geo-report/audit.json
```

`ci` writes a Markdown summary (ready for `$GITHUB_STEP_SUMMARY`) and a machine-readable JSON file, and exits `3` when the gate fails.

### GitHub Action

The repository ships a composite action you can reference directly from a site's repo:

```yaml
- uses: actions/checkout@v4
- uses: cobola/dsh-geo@v0.17.0
  with:
    url: https://journal123.com
    baseline: geo-baseline.json
    fail-on-regression: true
    fail-under: 60
    now: 2026-11-29T00:00:00Z
```

Inputs, outputs, and complete examples are in [action.yml](action.yml) and [examples/](examples/). Three boundaries worth knowing:

- A committed baseline is a reviewed file. The tool only writes a new one when none exists; it never overwrites yours.
- If the baseline came from a different rubric version (after a plugin upgrade), this run skips the score comparison and the summary says why. Otherwise a rule change would read as a site regression. Regenerate the baseline after upgrading.
- Thresholds and regression gates measure structural metrics. They do not measure ranking or traffic.

The CLI ships in the npm package too: `npx @cobola/dsh-geo --help`. Full CI examples in [docs/CI.md](docs/CI.md).

## MCP server

```sh
npx -y @cobola/dsh-geo mcp
```

A zero-dependency stdio server exposing `geo_scan`, `geo_fix_plan`, `geo_generate_llms`, `geo_generate_faq`, and `geo_history`. Reports are written to `.dsh-geo/` under the directory you start it in. Protocol behaviour and client setup: [docs/MCP.md](docs/MCP.md).

## Security boundaries

- **SSRF protection.** Public http(s) only. Loopback, private, link-local, CGNAT, NAT64/6to4/Teredo, documentation ranges, and cloud-metadata addresses are rejected. Hostnames are resolved before validation, the connection is pinned to the validated IP, every redirect hop is re-validated, and requests go out with `agent: false` so an environment proxy cannot substitute the connection.
- **robots.txt is honoured by default.** Checked on every request, on `/llms.txt`, on sitemaps, and on every redirect hop. A 5xx or unreachable robots.txt is treated as a full disallow per RFC 9309; an empty 200 means the whole site is allowed.
- **Redirect scope.** Cross-site redirects are refused. Only same-site `http → https` and bare-domain → `www` are followed, and the target origin's robots.txt is loaded first.
- **Limits.** 6 pages, 1.5 MB per response, 10 s per request (overall deadline), 250 ms per host (`Crawl-delay` capped at 5 s), HTML parse depth of 256.
- **Write scope.** Only `<workspace>/.dsh-geo/`. An out-of-bounds `reportDir` is an error. The scan engine itself writes no files.
- **Two-key confirmation for private targets.** Both the panel switch and the per-call argument are required. Cloud-metadata addresses (`169.254.169.254`, `100.100.100.200`, `fd00:ec2::254`, and their aliases) are always refused.
- **White-hat only.** Repair suggestions cover server rendering, structured data, robots/sitemap, and content structure. Nothing else.

## Known limits

- **Raw HTML only.** No JavaScript execution — by design, to match how retrieval pipelines read pages. It does not measure the rendered DOM, Core Web Vitals, rankings, traffic, or real AI citations.
- **It does not change your code.** `geo_fix_plan` produces a list. You or your agent apply the changes, then `geo_scan` verifies them.
- **Edge probing costs a few extra requests.** The scan sends four requests to the entry page, one each as `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`, and `Applebot` (no redirects followed), plus one request to a path that should not exist to check for soft 404s. `--no-edge-probes` turns off all five. Results come from the auditing machine's IP, so they prove an edge rule exists — not that the real crawler's IP is blocked too. A crawler your robots.txt disallows is skipped, since the crawler-policy rule already reports that decision.
- **Site-level switches are invisible.** Google has a "generative AI" control in Search Console that decides whether content feeds generative AI features in Google Search. It is a backend setting; a tool that reads site HTML cannot see it.
- **robots.txt only; WAF and CDN blocks are invisible.** If Cloudflare, AWS WAF, or Bot Fight Mode blocks AI crawlers at the edge, your robots.txt still says "allowed". The tool can read the declaration, not the actual admission. Perplexity and Anthropic both publish IP ranges and WAF allowlisting instructions for you to check yourself.
- **It does not look for your entity elsewhere.** No Google Knowledge Graph or Wikidata lookups, no checks that LinkedIn, GitHub, or Crunchbase profiles link back to you, no asking ChatGPT or Perplexity "who is this". Those need external data that changes constantly; the tool reads only the HTML your own site returns. `sameAs` validates that the declaration is well-formed — not that the profile exists or points at you.
- **The rubric is a rubric, not the truth.** Scores compare a site against its own history; they are not an absolute ranking across sites. Rules are auditable and editable, and the report prints `geo-rubric@7` (and `sort@2` for ordering).
- **The panel only edits defaults.** Scan results appear as conversation cards; trends come from `dsh-geo trend` (plain text, no charts).
- **npm carries the CLI and the library.** For the DSH plugin, a local directory install is still recommended so you are running the current checkout.

## Development

```sh
npm test        # full suite: rules, platforms, CI, MCP, tools, storage, panel, CLI, security boundaries
npm run docs    # regenerate docs/RULES.md after changing rules
```

npm publishing uses GitHub Actions OIDC trusted publishing, so no npm token is stored in the repository. Before the first publish, register `cobola/dsh-geo` and `.github/workflows/publish.yml` in the npm package settings — see [docs/NPM-TRUSTED-PUBLISHING.md](docs/NPM-TRUSTED-PUBLISHING.md).

## Repository layout

```
index.js            Host side: geo_scan / geo_fix_plan + Config
client.js           Browser side: the settings panel
lib/fetch.js        SSRF-guarded, rate-limited HTTP transport
lib/robots.js       robots.txt parser
lib/html.js         Dependency-free HTML parsing and fact extraction
lib/scan.js         Crawl pipeline
lib/rules.js        65 Core rules (single source of truth)
lib/platforms/      Platform profiles (Bing, Baidu, OpenAI, Perplexity)
lib/schema.js       schema.org field completeness and page-type matching
lib/generate.js     llms.txt and FAQ JSON-LD generators
lib/ci.js           CI audit, baselines, and quality gates
lib/mcp.js          stdio MCP server (hand-written JSON-RPC, no deps)
lib/score.js        Score aggregation (pure functions)
lib/report.js       Reports, repair lists, and diffs
lib/audit.js        High-level actions shared by the tools and the CLI
lib/store.js        .dsh-geo/ storage and path constraints
bin/dsh-geo.js      CLI
bin/dsh-geo-mcp.js  MCP binary entry
action.yml          GitHub composite action
docs/RULES.md       Rule reference (generated)
docs/WORKFLOW.md    One complete change → scan → verify loop
docs/GOOGLE.md      Google's generative AI guidance, mapped
docs/PROFILES.md    Platform profiles and source boundaries
docs/CI.md          CI baselines and thresholds
docs/MCP.md         MCP usage and protocol behaviour
docs/GENERATORS.md  Generators: extract, never invent
docs/OFFICIAL-GUIDANCE.md  Which official sentence backs each rule
test/               Fixtures and tests
```

## License

Apache-2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
