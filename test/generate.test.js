import assert from 'node:assert/strict';
import test from 'node:test';

import { FAQ_NOTE, LLMS_NOTE, generateFaqJsonLd, generateLlmsTxt } from '../lib/generate.js';
import { scanSite } from '../lib/scan.js';
import { FIXTURE_SCAN_OPTIONS, startFixtureServer } from './fixtures/server.js';

async function scanFixture(name) {
  const server = await startFixtureServer(name);
  try {
    return await scanSite(server.url('/'), FIXTURE_SCAN_OPTIONS);
  } finally {
    await server.close();
  }
}

test('llms.txt is built from crawled pages and says Google does not use it', async () => {
  const scan = await scanFixture('good-static');
  const result = generateLlmsTxt(scan);

  assert.match(result.content, /^# /, 'starts with an H1');
  assert.ok(result.content.includes(LLMS_NOTE), 'carries the Google disclaimer');
  assert.match(result.content, /## Pages/);
  assert.match(result.content, /## Sections/);
  assert.match(result.content, /## Machine-readable resources/);

  // Every listed page URL must be one that was actually crawled.
  const crawled = new Set(scan.pages.filter((page) => page.status === 200).map((page) => page.url.replace(/\/$/, '')));
  const listed = [...result.content.matchAll(/^- \[[^\]]+\]\((https?:\/\/[^)]+)\)/gm)]
    .map((match) => match[1].replace(/#.*$/, '').replace(/\/$/, ''));
  for (const url of listed) {
    assert.ok(crawled.has(url) || /\/robots\.txt$|\/sitemap\.xml$/.test(url), `unexpected link: ${url}`);
  }
  assert.ok(result.links >= 5);
});

test('llms.txt sections come from real headings with anchors', async () => {
  const scan = await scanFixture('good-static');
  const result = generateLlmsTxt(scan);
  const sectionLines = result.content.split('\n').filter((line) => /^- \[/.test(line) && line.includes('#'));
  assert.ok(sectionLines.length > 0, 'section anchors are present');
  for (const line of sectionLines) {
    assert.match(line, /^\- \[[^\]]+\]\(https?:\/\/[^)]+#[^)]+\)/);
  }
  // Headings must exist in the entry page's own sections.
  const primary = scan.pages.find((page) => page.depth === 0);
  const realHeadings = new Set((primary.facts.sections ?? []).map((section) => section.heading));
  for (const line of sectionLines) {
    const title = line.slice(line.indexOf('[') + 1, line.indexOf(']'));
    assert.ok(realHeadings.has(title), `fabricated heading: ${title}`);
  }
});

test('a site without a meta description gets a stated omission, not an invented summary', async () => {
  const scan = await scanFixture('bad-spa');
  const result = generateLlmsTxt(scan);
  assert.match(result.content, /No meta description was found/);
  const blockquote = result.content.split('\n').find((line) => line.startsWith('> '));
  assert.match(blockquote, /No meta description was found/, 'the summary line states the absence instead of inventing one');
});

test('FAQ JSON-LD only uses question headings that have a real answer', async () => {
  const scan = await scanFixture('good-static');
  const result = generateFaqJsonLd(scan);
  assert.ok(result.json);
  assert.equal(result.json['@type'], 'FAQPage');
  assert.ok(result.items.length > 0);

  // FAQ entries may come from any crawled page, not only the entry page.
  const allSections = scan.pages.flatMap((page) => (page.facts?.sections ?? []).map((section) => ({ page, section })));
  for (const item of result.items) {
    const found = allSections.find((entry) => entry.section.heading === item.question);
    assert.ok(found, `question not on any crawled page: ${item.question}`);
    const section = found.section;
    // The answer is that section's own prose, not generated text.
    const source = section.paragraphs.join(' ').slice(0, 30);
    assert.ok(item.answer.startsWith(source.slice(0, 20)), 'answer comes from the page');
  }

  for (const entity of result.json.mainEntity) {
    assert.equal(entity['@type'], 'Question');
    assert.equal(entity.acceptedAnswer['@type'], 'Answer');
    assert.ok(entity.acceptedAnswer.text.length >= 30);
  }
});

test('a site with no question headings yields no FAQ document', async () => {
  const scan = await scanFixture('bad-spa');
  const result = generateFaqJsonLd(scan);
  assert.equal(result.json, null);
  assert.match(result.skipped, /No question-shaped heading/);
});

test('generators state their limits in their own output', async () => {
  assert.match(LLMS_NOTE, /Google Search does not use/);
  assert.match(FAQ_NOTE, /August 2023/);
  assert.match(FAQ_NOTE, /does not earn rich results/);

  const scan = await scanFixture('good-static');
  const llms = generateLlmsTxt(scan);
  assert.ok(llms.content.includes('Google Search does not use this file'));
});
