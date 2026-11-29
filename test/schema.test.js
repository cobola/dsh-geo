import assert from 'node:assert/strict';
import test from 'node:test';

import { GOOGLE_RICH_RESULT_TYPES, SCHEMA_REQUIREMENTS, checkPageTypeSchema, checkSchemaCompleteness } from '../lib/schema.js';
import { scanSite } from '../lib/scan.js';
import { scoreScan } from '../lib/score.js';
import { FIXTURE_SCAN_OPTIONS, startFixtureServer } from './fixtures/server.js';

function pageWith(jsonLd, { depth = 0, path = '/', text = '' } = {}) {
  return {
    path,
    depth,
    url: `https://example.test${path}`,
    facts: {
      jsonLdEntities: jsonLd,
      jsonLdTypes: [...new Set(jsonLd.flatMap((entity) => {
        const type = entity['@type'];
        return typeof type === 'string' ? [type] : Array.isArray(type) ? type : [];
      }))],
      articleEntities: jsonLd.filter((entity) => entity['@type'] === 'Article'),
      faqEntities: jsonLd.filter((entity) => entity['@type'] === 'FAQPage'),
      questionHeadings: [],
      text,
      contentLength: text.length,
      textLength: text.length,
    },
  };
}

test('a complete Article passes and an incomplete one is reported with its gaps', () => {
  const complete = checkSchemaCompleteness([
    pageWith([{ '@type': 'Article', headline: 'H', author: { name: 'A' }, datePublished: '2026-01-01' }]),
  ]);
  assert.equal(complete.summary.total, 1);
  assert.equal(complete.summary.incomplete, 0);

  const incomplete = checkSchemaCompleteness([
    pageWith([{ '@type': 'Article', headline: 'H' }]),
  ]);
  assert.equal(incomplete.summary.incomplete, 1);
  assert.deepEqual(incomplete.entities[0].missingRequired.sort(), ['author', 'datePublished']);
  assert.ok(incomplete.entities[0].missingRecommended.includes('dateModified'));
});

test('empty strings and empty arrays do not count as filled', () => {
  const result = checkSchemaCompleteness([
    pageWith([{ '@type': 'Article', headline: '   ', author: [], datePublished: '2026-01-01' }]),
  ]);
  assert.ok(result.entities[0].missingRequired.includes('headline'));
  assert.ok(result.entities[0].missingRequired.includes('author'));
  assert.ok(!result.entities[0].missingRequired.includes('datePublished'));
});

test('unknown types are collected instead of guessed at', () => {
  const result = checkSchemaCompleteness([
    pageWith([{ '@type': 'MadeUpThing', name: 'x' }, { '@type': 'Product', name: 'p', offers: { price: 1 } }]),
  ]);
  assert.deepEqual(result.unknownTypes, ['MadeUpThing']);
  assert.equal(result.summary.total, 1, 'unknown types are not scored');
});

test('Google rich-result membership is stated, not implied', () => {
  assert.ok(GOOGLE_RICH_RESULT_TYPES.has('Article'));
  assert.ok(GOOGLE_RICH_RESULT_TYPES.has('Product'));
  // schema.org has these; Google does not consume them for rich results.
  assert.ok(!GOOGLE_RICH_RESULT_TYPES.has('TechArticle'));
  assert.equal(SCHEMA_REQUIREMENTS.TechArticle.required.length, 3);
});

test('page-type inference only fires on observable signals', () => {
  const product = checkPageTypeSchema(
    { startUrl: 'https://example.test/products/widget' },
    [pageWith([], { path: '/products/widget', text: 'Add to cart' })],
  );
  assert.equal(product.length, 1);
  assert.equal(product[0].pageType, 'product');
  assert.equal(product[0].present, false);

  const plain = checkPageTypeSchema({ startUrl: 'https://example.test/about' }, [pageWith([], { path: '/about', text: 'we are a team' })]);
  assert.deepEqual(plain, [], 'no signal means no claim');
});

test('the schema rule is a warn when the type only looks mismatched', async () => {
  const server = await startFixtureServer('bad-robots');
  try {
    const scan = await scanSite(server.url('/'), FIXTURE_SCAN_OPTIONS);
    const report = scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
    const finding = report.findings.find((entry) => entry.id === 'seo.schema-matches-page-type');
    // Inference must never be reported as a hard failure.
    assert.notEqual(finding.status, 'fail');
  } finally {
    await server.close();
  }
});

test('WebMCP forms are detected from the documented attributes', async () => {
  const server = await startFixtureServer('bad-spa', {
    routes: {
      '/': {
        type: 'text/html; charset=utf-8',
        body: `<!doctype html><html><body>
          <form toolname="createSupportRequest" tooldescription="Submits a request."><input name="q"></form>
          <form><input name="x"></form>
        </body></html>`,
      },
    },
  });
  try {
    const { analyzeHtml } = await import('../lib/html.js');
    const { scanSite: scan } = await import('../lib/scan.js');
    const result = await scan(server.url('/'), FIXTURE_SCAN_OPTIONS);
    const forms = result.pages[0].facts.webmcpForms;
    assert.equal(forms.length, 2, 'both forms are seen');
    assert.equal(forms.filter((form) => form.toolname && form.tooldescription).length, 1);
  } finally {
    await server.close();
  }
});

test('the WebMCP rule skips a site that does not use it', async () => {
  const server = await startFixtureServer('good-static');
  try {
    const scan = await scanSite(server.url('/'), FIXTURE_SCAN_OPTIONS);
    const report = scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
    const finding = report.findings.find((entry) => entry.id === 'geo.agent-tools');
    assert.equal(finding.status, 'skip', 'optional capability must not penalise a content site');
  } finally {
    await server.close();
  }
});
