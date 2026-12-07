# One full change → scan → verify loop

This document follows a real loop: find a problem, change the code, prove the change worked. Nothing outside the site is touched at any point.

## 1. Ask once, get a baseline

Inside the website project:

```text
How does my site's GEO score look?
```

The tool locates the site from the project (Nginx `server_name`, `CNAME`, or `dshGeo.site` in `package.json`), scans it, and returns:

```text
GEO score: 79.1/100 (B Usable) — https://example.com/
6 page(s), 36 pass / 9 partial / 5 fail / 6 n/a
Saved: .dsh-geo/latest.json
```

**Treat this result as the baseline.** Every later comparison is measured against it.

## 2. Read the plan, not the list

```sh
dsh-geo fix-plan
```

The output has a "grouped by root cause" section:

```text
| Root cause                           | Items | Effort              |
|--------------------------------------|-------|---------------------|
| Content shape (Q&A, summary…)        | 6     | template or content |
| Metadata (title, description, dates) | 2     | a few lines         |
| Server rendering (is the body sent?) | 2     | architecture        |
```

Failures in the same group usually clear with one change. Work the `a few lines` groups first, then the `architecture` ones.

## 3. Pick one item and change only that

Example: `cite.freshness` fails, with the evidence "no publication or update date declared".

The fix is in the plan: emit `datePublished`/`dateModified`, and show a last-updated date in the body content.

Add this to the template:

```html
<time datetime="2026-11-30">Last updated: November 30, 2026</time>
```

**Change only this one place** and leave everything else alone. That way the re-scan tells you unambiguously that this change caused the movement.

## 4. Re-scan with the same reference time

```sh
dsh-geo scan https://example.com --now 2026-11-30T00:00:00Z --save
```

`--now` must match the previous run. Otherwise checks such as content freshness shift as time passes, and you cannot tell whether the code changed or the clock did.

The comparison in the result:

```text
Against previous 2026-11-30T00:00:00.000Z: 79.1 → 81.4 (+2.3)
```

## 5. Read the diff to confirm the fix

```sh
dsh-geo diff .dsh-geo/history/<previous>.json .dsh-geo/latest.json
```

```text
Fixed 1: cite.freshness
Regressed 0
Still failing 13
```

**A regression count of 0 is the only proof the fix is correct.** Fixing one item sometimes breaks another (adding `<time>` but disturbing the heading hierarchy, for example), and the diff names it.

## 6. Wire it into the gate

Configure it once and it runs on every PR:

```yaml
- uses: actions/checkout@v4
- uses: cobola/dsh-geo@v0.17.1
  with:
    url: https://example.com
    baseline: geo-baseline.json
    fail-on-regression: true
    now: 2026-11-30T00:00:00Z
```

The baseline file is generated once with `dsh-geo ci --write-baseline geo-baseline.json` and committed to the repository. After that, any PR that drops the score or regresses a rule fails.

## Common misreadings

| Symptom | Cause |
|---|---|
| Score changed but no code changed | `--now` differs between runs, or the site content is itself changing (an unchanged rubric version in the output is what tells you the site is moving) |
| Score unchanged but the plan changed order | Ordering version `sort@N` changed: a tool upgrade affects order only, never the score |
| Fix applied but the diff reports a regression | The change affected another rule; read the `regressed` list in the diff |
| Local and CI runs disagree | Different page budget, robots policy, or timeout settings |
| Platform scores moved but Core did not | Platform profiles score independently and never affect the Core total |

## Limits

- The tool **does not modify the site**. Changing the code is your job; the tool only judges and verifies;
- the score measures structural readiness, **not rankings or AI citation results**;
- the repair list is ordered by how many points each fix recovers, computed from the rule weight and the dimension weight, and you can check the gains against the score;
- effort and root cause are engineering judgement, play no part in scoring, and only break ties when two items recover the same number of points.
