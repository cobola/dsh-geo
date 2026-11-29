# Publish dsh-geo to npm with GitHub OIDC

The repository uses npm Trusted Publishing so GitHub Actions receives a short-
lived OIDC credential instead of storing a long-lived npm publish token.

## Repository details

- GitHub repository: `cobola/dsh-geo` (public)
- Workflow filename: `publish.yml`
- Workflow path: `.github/workflows/publish.yml`
- Package: `@cobola/dsh-geo`
- Registry: `https://registry.npmjs.org`

## One-time npm setup

A package maintainer must configure the trust relationship on npmjs.com:

1. Open **Packages → @cobola/dsh-geo → Settings → Trusted Publisher**.
2. Select **GitHub Actions**.
3. Enter organization/user `cobola`.
4. Enter repository `dsh-geo`.
5. Enter workflow filename `publish.yml` (filename only, not the path).
6. Leave environment blank; this workflow does not use a GitHub environment.
7. Enable the allowed action **npm publish**. New trusted publishers may only allow
   staged publishing by default; this workflow uses direct publishing.
8. Save the trusted publisher configuration.

npm requires a package settings page to configure this relationship. Since
`@cobola/dsh-geo@0.2.0` has not yet been published, the package may not have a settings
page yet. If npm does not allow adding a trusted publisher before the first
version exists, make one initial manual publication from a maintainer machine
with npm 2FA enabled, then immediately add the trusted publisher and use OIDC
for all subsequent versions. Do not add a long-lived publish token to GitHub.

A new trusted-publisher configuration must complete its first successful
workflow publish within npm's validation window (currently two days); otherwise
delete and recreate the configuration.

## Release procedure

1. Update `package.json` version and `CHANGELOG.md`.
2. Run `npm ci`, `npm test`, `npm run docs`, and `npm pack --dry-run`.
3. Commit and push the release changes to `main`.
4. Create and push a matching version tag, for example:

   ```sh
   git tag -a v0.2.1 -m "Release @cobola/dsh-geo v0.2.1"
   git push origin v0.2.1
   ```

5. GitHub Actions verifies the package and publishes it to npm using OIDC.
6. Verify at `https://www.npmjs.com/package/@cobola/dsh-geo` and with:

   ```sh
   npm view @cobola/dsh-geo version --registry=https://registry.npmjs.org
   ```

The workflow can also be started manually, but it still checks that the
workflow run is in the canonical `cobola/dsh-geo` repository and that the tag
matches `package.json`.

## Security notes

- The workflow grants `id-token: write` only to the publishing job.
- No `NPM_TOKEN` secret is used.
- The workflow runs tests and checks generated documentation before publishing.
- npm provenance is generated automatically for public GitHub-hosted OIDC
  publishes when supported by npm.
- Do not publish from forks; the workflow has a repository identity guard.
