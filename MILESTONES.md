# Milestones and release policy

## Rules

```text
0.M.0   milestone. A complete, usable set of capabilities for the user.
0.M.N   a point release after that milestone. N starts at 1: bug / copy / dependency fixes only, no new capability.
```

**One feature is not one version.** Whether something deserves a release is
decided by "can the user now finish a complete task because of it", not by
"how much code I wrote today".

### What counts as a milestone (0.M.0)

All of these must hold:

1. It has a **goal the user can say out loud** (for example "I install it, ask
   one question, and get a trustworthy score");
2. Between the previous milestone and now, **no single intermediate state
   installs as something complete**;
3. It has an acceptance check written in this file.

### What counts as a point release (0.M.N)

- Bug fixes;
- Copy changes, documentation changes, dependency version bumps;
- No change to the tool's behavioural contract (arguments, output fields, exit
  codes).

### What never goes into a release

- Refactoring, deleting dead code, splitting files — these ride along with the
  next milestone;
- Experimental changes — they stay on a branch and get no tag.

### Who decides a release

**A tag and an npm publish happen only after a human confirms.** Committing to
git is always allowed; releasing is not.

---

## Milestones

### M1 — 0.14.0 「A stranger installs it, asks one question, and gets a trustworthy answer」

**User goal**: someone who has never used it installs the plugin, asks "how
does my site score for GEO" inside a website project, and gets a readable
answer within 5 minutes — without reading the source along the way, and
without the plugin picking a site to crawl on its own.

This milestone covers both "is the inference accurate" and "can a stranger use
it", because to the user these are the same moment: the first question after
installing.

Scope:

| Item | Status |
|---|---|
| The tool accepts an omitted URL | Done |
| Site inferred from the workspace (declaration > Nginx/Caddy > CNAME > package.json) | Done |
| Inference confidence grading: only declarations and deployment facts count | Done |
| Nothing inferred → stop and say "this project does not publish a website" | Done |
| Guess only → stop and ask the user, do not scan | Done |
| Remember the user's answer (`dshGeo.site` in `package.json`, or `.dsh-geo/site.json` when there is none) | Done |
| In-chat card layout (label truncation, bar proportions) | Done |
| Tool descriptions match how users ask, trigger phrases in both languages, replies in the user's language | Done |
| README above the fold: what to install, what to ask first after installing | Done |
| How to read a score (what the grades mean, the readiness boundary) | Done |
| Version numbers in the README and install commands no longer go stale (badge and latest instead) | Done |
| Where reports go is visible (an explanation of the hidden `.dsh-geo/` directory) | Done |
| The local/staging switch is findable the first time you hit it | Done |

Acceptance: hand the README to someone who has not seen the project; they
install it unaided, ask one question, understand what the score means, and can
say that the score does not measure ranking.

### M2 — 0.15.0 「After the score you know what to change first, and after the change you can prove you got it right」

**User goal**: two things that happen back to back in real use, merged into
one milestone.

- **After reading the score**: not just which checks failed, but **which to
  change first** — two rules with the same weight of 3, one a 3-line change
  and one that requires reworking the rendering architecture;
- **After changing**: work through the list, scan again, and see plainly
  "these got fixed, that one regressed", and be able to gate it in PR CI.

Why one milestone: both happen after "already used it once". Shipped
separately, the user would install twice and still only complete half the
scenario.

#### Item one: what to change first

Today the tool orders by **rule weight**, but weight is not priority. The real
situation:

```text
"body not in initial HTML"  weight 3  fixing it means reworking the rendering architecture
"add dateModified"          weight 3  fixing it is a 3-line change
```

Same weight, a 100× difference in cost. What the user wants is "which one
first".

Approach: give every rule two declared fields, **used only for ordering and
display, never in any score**:

| Field | Value | Meaning |
|---|---|---|
| `effort` | `trivial` / `moderate` / `architectural` | roughly how much this one item takes to change |
| `rootCause` | e.g. `server-render` / `metadata` / `crawler-policy` | several failures often share one source |

`rootCause` lets a report say "fix server rendering and these 8 disappear
together", instead of listing 8 items and leaving the user to find the
pattern.

**Boundary**: `effort` is engineering judgement, not measured from the HTML.
It is used only for ordering, and the report and the card must say that the
ordering is advisory.

#### Item two: after the change, prove the change was correct

| Item | Status |
|---|---|
| The list `geo_fix_plan` generates can be executed directly by an agent | Existing |
| The rescan diff lists fixed / regressed / still failing item by item | Existing |
| `dsh-geo ci` and the GitHub Action are available | Existing |
| Reproducibility with a fixed reference time has documentation and tests | Existing |
| An end-to-end "change → scan → verify" example is written into the docs (`docs/WORKFLOW.md`) | Done |

#### Scope summary

| Item | Status |
|---|---|
| Rules gain `effort` and `rootCause` declarations (56 rules) | Done |
| The repair list aggregates by rootCause and orders by effort within a group | Done |
| The report and the card say the ordering is advisory | Done |
| An end-to-end "change → scan → verify" example (`docs/WORKFLOW.md`) | Done |

Acceptance:

- On the same site, `geo_fix_plan` separates "a few lines" from
  "architecture", and groups failures that share a cause;
- The score is identical to M1 (the new fields take no part in the
  calculation);
- On a real site, change one thing → rescan → the diff names the fixed item
  exactly and reports no false regression.

#### Correction (0.15.1)

M2 ordered by "how many findings one change clears" as if that were the gain,
but a count is not points: one metadata fix worth +1.3 sat ahead of three
failures worth +7.5, while the CLI kept saying "ordered by impact". A user
rescanning the same site saw the list in a different order and could only
suspect the tool or the site had gone wrong.

0.15.1 orders by "roughly how many points the total score gains once this item
is fixed", with `effort` breaking ties only; the output prints both the rubric
(`geo-rubric@N`, decides the score) and the ordering (`sort@N`, decides only
the order), and cross-version comparisons say plainly either "the scores
cannot be compared directly" or "the order changes, the score is unaffected".

### M3 — 0.16.0 「The entity graph: from 『is anything declared』 to 『is what is declared correct』」

**User goal**: when a site declares "who I am" with JSON-LD, the tool can tell
that this self-declaration **contradicts itself**:

```text
one entity has a different @id on each of two pages  → search engines see two partial entities
company and founder share @id #organization          → two entities are collapsed into one
sameAs holds a GitHub repo, a DOI, a PyPI package    → that is not "who you are", it is "what you wrote"
the JSON-LD name appears nowhere on the page         → the schema was copied from another site
```

All four are decidable from HTML already fetched, with no access to
Google/Wikidata, so they break neither determinism nor the boundaries.

Scope:

| Item | Status |
|---|---|
| `lib/entity.js`: entity extraction, name normalisation, sameAs classification (works vs profile pages) | Done |
| `trust.entity-id-single`: one entity has exactly one canonical @id | Done |
| `trust.entity-type-clash`: an `@id` does not carry both the Organization and Person types | Done |
| `trust.sameas-hygiene`: sameAs holds profile pages only; a work there is a fail, with the correct property named | Done |
| `trust.entity-name-visible`: the JSON-LD name must appear in the title, H1 or body content | Done |
| JSON-LD extraction covers inline entity properties such as author/publisher/founder | Done |
| `bad-entity` fixture: structurally sound, only the entity graph is wrong | Done |
| README boundaries: it queries no external knowledge graph and checks no third-party profile | Done |

Acceptance:

- `good-static` still scores 100 (the new rules all pass or skip);
- `bad-entity` fails or warns only on the four entity rules and passes or
  skips every other rule — locked by a test, so the total score cannot hide a
  second cause;
- The four rules make zero network calls and zero model calls, and two
  scorings of the same fixture are byte-identical;
- The score change is attributable: the 7 new points of weight all sit in the
  trust dimension, and `geo-rubric@5` marks this change.

### M4 + M5 — 0.17.0 「AI can actually get in: allowed on paper does not mean reachable」

**User goal**: a site writing "allowed" in robots.txt does not mean an AI
crawler can actually fetch the page, and does not mean the content will
actually be cited in an answer. This milestone fills in what can be verified
statically or semi-statically beyond the "declaration layer": display
boundaries, edge reachability, entity graph completeness, HTTP semantics,
production domain consistency.

The original M5 (reachability and engineering hygiene) ships in this version,
so that five unrelated small checks do not each get a release of their own.

Scope:

| Item | Status |
|---|---|
| `disc.ai-preview-controls`: reads `nosnippet` / `max-snippet:0` from meta robots and `X-Robots-Tag` | Done |
| A `data-nosnippet` occurrence is a warn (protecting a passage locally is reasonable, switching off the whole page is not) | Done |
| `noindex` is a skip, left to `disc.indexable` | Done |
| `bad-preview` fixture: good-static plus robots meta and one data-nosnippet, breaking only that one thing | Done |
| Docs: `docs/OFFICIAL-GUIDANCE.md` records the official basis and the decision boundaries | Done |

Acceptance:

- `good-static` still 100; `bad-preview` fails only this one rule and passes
  or skips the rest (locked by a test);
- All three sources are covered by tests: meta, header, `data-nosnippet`;
- Rubric `geo-rubric@6`, 61 rules in total.

#### Part two: reachability and completeness beyond the declaration

| Item | Status |
|---|---|
| `disc.ai-crawler-reachability`: probes the entry page with 4 search crawler user agents and recognises 403/429/503 and `cf-mitigated` challenge pages | Done |
| `disc.soft-404`: requests one fixed non-existent path and distinguishes a real 404, a 200 "not found" page and redirect merging | Done |
| `disc.host-consistency`: canonical/sitemap pointing at a preview domain (vercel.app and so on) is a fail, a host different from the entry domain is a warn | Done |
| `trust.entity-id-resolves`: a `{"@id": …}` reference must resolve to a node in the site graph | Done |
| `manifest.llms-structure` deepened: ≤15 KB, a single H1, Content-Type checks | Done |
| The scan artifact gains `probes` / `soft404` / deeper llms facts, on by default and switchable off with `--no-edge-probes` | Done |

Acceptance: `good-static` still 100; every new rule has a positive and a
negative case; probing and soft-404 add a fixed 5 requests and change neither
determinism nor rate limiting.

### Explicitly not doing: a standalone skill

We considered writing "how to explain the score and give advice per goal" as a
skill and installing it into several agents' skill directories. Not doing it,
because:

- What the tool returns already carries the evidence and the fix for every
  failure, and a model can answer from that; a skill would state the same
  facts twice;
- What is genuinely missing is **priority and root cause** (item one of M2
  above), and that is content the engine should produce, not wording in a
  manual;
- A DSH plugin writing into directories such as `~/.claude/skills` oversteps
  its remit and cannot be verified;
- Other agents that want it can go through `dsh-geo mcp` — that is the
  protocol standard, and we do not need to adapt to each vendor's directory
  layout.

---

## Release history (one-time note)

On 2026-11-29 we shipped 13 versions in one day (0.2.0 → 0.13.0), because we
treated "finishing one thing" as "shipping one version". That was the wrong
approach, and it meant:

- Users could not tell which version to install;
- Several versions between 0.6.0 and 0.12.0 were skipped by users;
- Version numbers lost their discriminating power.

From 0.14.0 on, releases follow the milestone rules in this file. Historical
versions are not adjusted retroactively; they are only recorded in
`CHANGELOG.md`.
