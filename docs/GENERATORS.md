# Content generators

Two generators: `generate-llms` and `generate-faq`. They extract content from **pages that were actually fetched**; they do not invent it.

```sh
dsh-geo generate-llms https://journal123.com --out llms.txt
dsh-geo generate-faq https://journal123.com --out faq.json
```

They can also be called over MCP: `geo_generate_llms`, `geo_generate_faq`.

## Why they do not invent

The temptation for a generator is to look "more complete": add a summary, pad out a few FAQs. But the entire premise of this tool is **traceable evidence**. If a generator outputs text that does not exist on the site, it is misrepresenting that site to a model — exactly the behaviour we criticise in an audit.

So both generators only extract:

- **The sections of llms.txt** come from `<h2>`/`<h3>` headings that really exist on the page, with their real `id` anchors;
- **The answers in the FAQ** are that section's own body content, not rewritten;
- When a page has no meta description, the output **states that it is missing** instead of making one up;
- When the site has no "question-shaped heading with a real answer", **no FAQ document is generated** and the exit code is `4`.

## llms.txt

Structure:

```text
# <site name>

> <meta description of the entry page; state that it is missing if there is none>

Note: Google Search does not use this file. ...

## Pages
- [page title](URL)

## Sections
- [real heading](URL#anchor) — excerpt of that section's body content

## Machine-readable resources
- [sitemap](URL)
- [robots.txt](URL)
```

**Important**: Google Search explicitly does not use `llms.txt`. It serves other agents and tools that choose to read it. This sentence is written into the generated file, not only into the documentation.

## FAQ JSON-LD

```json
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    { "@type": "Question", "name": "...", "acceptedAnswer": { "@type": "Answer", "text": "..." } }
  ]
}
```

**Important**: in August 2023 Google limited FAQ rich results to authoritative government and health sites, so the great majority of sites no longer receive that rich result. This markup is still valid and still machine-readable structure, but it is **not a rich result opportunity**. This sentence is likewise written into the output.

Reference: [Google: Changes to HowTo and FAQ rich results](https://developers.google.com/search/blog/2023/08/howto-faq-changes)

## Boundaries

- The generators **do not modify the site**; they only output text or JSON;
- They do not publish and do not write into the site repository; you decide where the output goes;
- They do not generate content, expand content, or rewrite content for optimisation;
- The generated files need human review before going live.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Generated successfully |
| 4 | Cannot generate a FAQ (the site has no usable question headings and answers) |
