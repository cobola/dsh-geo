# Changelog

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
