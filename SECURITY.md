# Security Policy

## Scope

`dsh-geo` is a local-first website audit tool. It fetches public URLs, parses raw
HTML, and writes reports under `.dsh-geo/`. The security boundary includes:

- SSRF protection and cloud-metadata blocking;
- DNS validation and redirect handling;
- robots.txt enforcement;
- request, response, parser, and history limits;
- workspace-local report writes;
- DSH tool argument and cancellation handling.

## Reporting a vulnerability

Please do not open a public issue for an exploitable security problem. Until a
security contact is published for the project, report privately to the project
maintainer through the repository's private security channel, including:

1. affected version or commit;
2. a minimal reproduction that does not contain real credentials or private
   customer data;
3. impact and prerequisites;
4. any proposed mitigation.

Allow reasonable time for investigation and a fix before public disclosure.

## Safe testing

- Use the included local fixtures with `allowPrivate` / `--allow-private` only
  on systems you own.
- Never test cloud metadata endpoints or third-party private networks.
- Do not commit `.dsh-geo/latest.json` from a real site if it contains sensitive
  page text, staging URLs, headers, or internal paths.
- Review reports before uploading them to CI artifacts; reports can contain
  bounded raw-text extracts from audited pages.
- Do not include API keys, cookies, authorization headers, or private URLs in
  issues, fixtures, or pull requests.

## Security design notes

The scanner is intentionally conservative: public mode rejects private and
reserved destinations, direct-connects instead of inheriting environment proxy
routing, revalidates every redirect, honors robots.txt by default, and refuses
to write outside the workspace's `.dsh-geo/` directory.
