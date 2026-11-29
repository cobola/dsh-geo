# Contributing to dsh-geo

Thank you for helping improve the project.

## Before you start

`dsh-geo` is a local-first, read-only website visibility audit. It scans a
public URL, returns reproducible evidence and a prioritized fix plan, and never
edits the audited site. It is not a ranking database, traffic analytics product,
or guarantee of AI citations.

Please open an issue before large changes. Small bug fixes, fixture additions,
documentation improvements, and source-backed rule improvements are welcome.

## Release policy

Releases follow the milestones in [MILESTONES.md](MILESTONES.md):

```text
0.M.0   a milestone: one group of capabilities that is complete for users
0.M.N   a small fix after that milestone (N from 1): bugs, copy, dependencies
```

One feature is not one version. Commit to `main` freely, but a tag and an npm
publish require a maintainer's explicit go-ahead — see the rule in
MILESTONES.md for what qualifies.

## Development setup

```sh
npm install
npm test
npm run docs
```

The project targets Node.js 22 and DeepSeek Harness 0.2.2-rc.5 or later within
the declared engine range. It has no build step; the browser half is the DSH
lazy-module format in `client.js`.

## Adding or changing a rule

Rules live in `lib/rules.js` and are deterministic functions of the scan
artifact plus the explicit reference time. A rule contribution must include:

- a stable rule id;
- one of the five existing dimensions;
- a positive weight and a clear title;
- an evidence string that explains the observed fact;
- an actionable, white-hat fix;
- a verification condition that a later scan can observe;
- tests covering pass, fail, warn, or skip behavior as appropriate;
- a source link when the rule claims to represent a platform requirement.

Do not add a rule based only on an undocumented GEO tactic. If a platform has
not publicly documented a behavior, label the check as advisory or experimental
and keep it out of the Core score. See `docs/GOOGLE.md` and `docs/PROFILES.md`.

After changing the rule table:

```sh
npm run docs
npm test
```

`docs/RULES.md` is generated; do not edit it by hand.

## Fixtures and security tests

Use `test/fixtures/` for reproducible sites. Keep fixtures self-contained and
free of credentials. Add SSRF, redirect, robots, size, timeout, parser, and
workspace-path tests when changing those boundaries. Never point tests at a
third-party private address.

## Product copy

Copy should describe the user outcome first: a site can be discovered,
understood, and cited more reliably. Avoid promises about rankings, traffic, or
AI citations. Keep the distinction between a structural audit and platform
analytics explicit.

## Pull requests

A useful pull request includes:

- the problem and user impact;
- the files changed;
- tests run and their output;
- any change to baseline scores;
- source links for platform-specific claims;
- security and privacy implications;
- documentation updates.

Please do not commit real `.dsh-geo/` reports, generated package tarballs,
private URLs, credentials, or machine-specific profile files.

## License

By contributing, you agree that your contribution is licensed under the
Apache License, Version 2.0, as described in `LICENSE`.
