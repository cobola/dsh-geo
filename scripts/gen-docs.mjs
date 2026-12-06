/**
 * Generate docs/RULES.md from the rubric.
 *
 * The rubric is code, so the reference table is generated rather than kept in
 * sync by hand. `test/rules.test.js` compares the checked-in file with this
 * output; run `npm run docs` after changing weights, titles or fixes.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DIMENSIONS, RUBRIC_VERSION, RULES } from '../lib/rules.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.join(HERE, '..', 'docs', 'RULES.md');

export const FIXTURES = [
  { name: 'good-static', total: '100.0', grade: 'A+', pages: 5, note: 'All five dimensions pass — a perfect score is reachable' },
  { name: 'bad-spa', total: '35.1', grade: 'F', pages: 1, note: 'Body lives only in JavaScript; the crawler sees an empty shell' },
  { name: 'bad-robots', total: '77.2', grade: 'B', pages: 5, note: 'Content is readable; blocking third-party AI crawlers raises a warning, but Googlebot still gets through' },
  { name: 'bad-entity', total: '94.7', grade: 'A+', pages: 5, note: 'Structurally sound, but the entity graph is wrong: split @ids, a type collision, work URLs in sameAs, a name the page never shows' },
  { name: 'bad-preview', total: '98.6', grade: 'A+', pages: 5, note: 'Structurally sound, but the entry page opts out of snippets: nosnippet + max-snippet:0 + data-nosnippet' },
];

function table() {
  const lines = [];
  for (const dimension of DIMENSIONS) {
    lines.push(`### ${dimension.title} (${dimension.weight} points)`);
    lines.push('');
    lines.push('| Rule ID | Pillar | Weight | Effort | Root cause | Check | Repair |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const rule of RULES.filter((entry) => entry.dimension === dimension.id)) {
      lines.push(`| \`${rule.id}\` | ${rule.pillar.toUpperCase()} | ${rule.weight} | ${rule.effort} | \`${rule.rootCause}\` | ${rule.title} | ${rule.fix.replaceAll('|', '\\|')} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function renderRulesDoc() {
  return `# GEO scoring rubric (${RUBRIC_VERSION})

This file is generated from \`lib/rules.js\` by \`scripts/gen-docs.mjs\`. Do not edit it by hand. Run \`npm run docs\` after changing a rule.

## 1. How the total score is calculated

1. Every rule returns one status: \`pass\`, \`warn\` (partial), \`fail\`, or \`skip\` (not applicable).
2. A rule's score factor: pass = 1, partial = 0.5, fail = 0, not applicable = 0.
3. Dimension score = \`earned weight / applicable weight x 100\`, rounded to one decimal place. \`skip\` leaves the denominator, so an irrelevant check such as "the site has no images" cannot cost points.
4. Total score = \`sum of (dimension score x dimension weight) / 100\`. The weights are fixed: **Discoverability 25 / Parsability 20 / Citability 25 / Entity and trust 15 / Machine manifest 15**.
5. Grades: A+ >= 90, A >= 80, B >= 70, C >= 55, D >= 40, F < 40.

Scoring is a pure function of \`(scan artifact, rule catalog, now)\`: it calls no model, reads no system clock, and samples nothing at random. \`now\` only affects freshness checks, and the caller must pass it explicitly (the CLI's \`--now\`) to keep results reproducible across days.

## 2. Rule catalog

Effort and root cause are engineering judgement. They only order and group the repair list and never affect any score.

${RULES.length} rules in total, assigned to three pillars: SEO ${RULES.filter((r) => r.pillar === 'seo').length}, AEO ${RULES.filter((r) => r.pillar === 'aeo').length}, GEO ${RULES.filter((r) => r.pillar === 'geo').length}. The pillars are a second view of the same rules and do not change the Core total. Each rule's pass condition, evidence format, and failure threshold live in \`evaluate()\` in \`lib/rules.js\`; the evidence is written into the report at run time (\`findings[].evidence\`), so the report itself explains why a site scored what it did.

${table()}
## 3. Fixtures and baseline scores

Each fixture's baseline score at the fixed reference time \`2026-06-15T00:00:00Z\` is locked by \`test/fixtures.test.js\`:

| Fixture | Total | Grade | Pages | What it demonstrates |
|---|---|---|---|---|
${FIXTURES.map((fixture) => `| \`${fixture.name}\` | ${fixture.total} | ${fixture.grade} | ${fixture.pages} | ${fixture.note} |`).join('\n')}

Any change to a rule or a fixture moves these numbers, and the test fails immediately. To update a baseline, first confirm the change is **intentional**, then update the fixture and the expected value in the test together.

## 4. Boundaries of the scan artifact

- Raw HTML only. Nothing is rendered and no JavaScript runs, so the rules see the same content a retrieval pipeline sees.
- Limits: 6 pages by default, 1.5 MB per response, 10 s per request (overall deadline), 250 ms per host; HTML parse depth is capped at 256 levels.
- robots.txt applies to every request by default, including \`/llms.txt\`, sitemaps, and **every redirect hop**. A disallowed hop is never requested; if the entry page is disallowed, the scan stops and sets \`blockedByRobots\`. A robots.txt that returns 5xx or cannot be reached is treated as a full disallow per RFC 9309 (\`--no-robots\` overrides this explicitly); an empty 200 means the whole site is allowed.
- Cross-site redirects are refused (\`FETCH_CROSS_SITE_REDIRECT\`). Only same-site upgrades are followed: \`http -> https\` and bare domain -> \`www\`. When a same-site redirect is accepted, the target origin's robots.txt is reloaded before the crawl continues.
- Targets must be public http(s): loopback, private, link-local, CGNAT, NAT64, 6to4, Teredo, and metadata addresses are rejected. A hostname is resolved and the connection pinned to the validated IP, with every redirect hop re-validated. Requests go out directly rather than through an environment proxy, so a proxy cannot resolve or connect on our behalf and bypass validation.
- The scan engine returns a JSON artifact and writes no files itself. The tool layer (\`geo_scan\` / \`geo_fix_plan\`) and the CLI's \`--save\` write into the session workspace's \`<cwd>/.dsh-geo/\`: \`latest.json\`, \`history/\`, \`report.md\`, \`fix-plan.md/.json\`. Paths are confined to \`.dsh-geo/\`; anything outside is refused.
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.dirname(OUTPUT), { recursive: true });
  fs.writeFileSync(OUTPUT, renderRulesDoc());
  process.stdout.write(`wrote ${path.relative(process.cwd(), OUTPUT)} (${RULES.length} rules)\n`);
}