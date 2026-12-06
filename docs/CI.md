# Running a GEO audit in CI

Given the same tool version, scan configuration, target content, and reference time, CI, local, and agent runs produce the same reproducible result. That makes CI useful for two jobs:

1. **No regressions**: run it once per PR and fail the build when the score is below the threshold;
2. **Verify a fix**: compare the score before and after a change with a pinned `--now`, so any movement is attributable to the code.

The package is published to npm and can be installed directly as a development dependency.

## Option A: install from npm (recommended)

```sh
npm install --save-dev @cobola/dsh-geo
npx dsh-geo --version
```

## Option B: check out the tool repository in CI

```yaml
name: GEO audit

on:
  pull_request:
  workflow_dispatch:

jobs:
  geo:
    runs-on: ubuntu-latest
    env:
      SITE: https://journal123.com
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Checkout dsh-geo
        uses: actions/checkout@v4
        with:
          repository: <your-org>/dsh-geo
          path: .dsh-geo-tool

      - name: Install tool
        run: npm --prefix .dsh-geo-tool ci

      - name: Audit site
        run: |
          # Pin <REFERENCE_TIME> once as the reference time and reuse the
          # same value on every re-scan, so the comparison isolates code changes.
          node .dsh-geo-tool/bin/dsh-geo.js scan "$SITE" \
            --save \
            --now <REFERENCE_TIME> \
            --fail-under 80

      - name: Upload report
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: geo-report
          path: .dsh-geo/

      - name: Job summary
        if: always()
        run: cat .dsh-geo/report.md >> "$GITHUB_STEP_SUMMARY"
```

### Keep a baseline so the diff means something

`--save` writes the result to `.dsh-geo/latest.json` on every run and compares it with the **previous** one. CI runners are stateless, so pick one of these baseline strategies to make that diff meaningful:

- **Commit the baseline**: commit `.dsh-geo/latest.json` to the site repository (this file only, never `history/`), and every audit then diffs against the copy in the repository; open a separate PR when the baseline needs updating.
- **Cache**: cache `.dsh-geo/` with `actions/cache`, keyed on the branch name. Caches can be evicted, so this suits watching trends rather than gating on a threshold.
- **Build artifact**: download the previous workflow's report as an artifact, then run `dsh-geo diff` against it.

Committing only `latest.json` looks like this:

```yaml
      - name: Use committed baseline
        run: |
          mkdir -p .dsh-geo
          if [ -f geo-baseline.json ]; then cp geo-baseline.json .dsh-geo/latest.json; fi
```

## Thresholds and exit codes

| Exit code | Meaning |
|---|---|
| 0 | Scan completed and the score passed (or `--fail-under` was not set) |
| 1 | Scan or runtime error |
| 2 | Usage error |
| 3 | Score below `--fail-under` |

Watch the score for a while before you set a threshold: `--fail-under 80` is meaningful for a site like `good-static` that scores full marks, but a newly launched site will sit red indefinitely. The safer setup is to **gate on regressions only**: save the baseline and use the `diff` output to check whether `regressed` is empty.

## A reproducible `--now`

`--now` only affects the content freshness checks. Pinning it in CI buys two things:

- repeated runs on the same commit produce byte-identical output, which suits caching and diffing;
- when you compare two commits, the score delta cannot absorb several months of elapsed time.

The pinned value does not have to be today; it states which day this audit treats as the reference time.

## Security and data

- A scan writes only to `.dsh-geo/` and never touches other files in the site repository; `--dir` can only point inside `.dsh-geo/`.
- By default the scan honours robots.txt, rejects private and metadata addresses, and rate-limits and caps response size; in CI, do not use `--no-robots` or `--allow-private` to scan a site that is not yours.
- Reports contain excerpts of page body content (`scan.pages[].facts.text` in `latest.json`). If the site has non-public content, confirm permissions before uploading the artifact.

## Scheduled audits

No extra service is needed: run it once a day with the GitHub Actions `schedule` trigger and keep the result as an artifact or in a separate reports repository.

```yaml
on:
  schedule:
    - cron: '17 2 * * 1'
  workflow_dispatch:
```

## The bundled composite action

This repository ships an action ([action.yml](../action.yml)), so the site repository needs no install script:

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

It outputs `total` and `grade`, writes the Markdown summary to the job summary, and uploads the report as an artifact.

## Using the baseline correctly

1. Generate `geo-baseline.json` with the manually triggered baseline workflow ([examples/geo-baseline.yml](../examples/geo-baseline.yml));
2. download the artifact and commit it to the repository;
3. have the PR workflow reference that file for the comparison.

The tool writes a new baseline only when **no baseline is supplied**; an existing file is never overwritten by the current run, so a gate that has already been reviewed cannot be changed silently.

## What the threshold measures

`--fail-under` and `--fail-on-regression` measure structural signals:

- a dropped score or a regressed rule means the structure got worse;
- they do **not** measure rankings, traffic, or AI citations.

If the team wants a regression gate without an absolute score gate, leave `fail-under` empty and enable `fail-on-regression` alone.
