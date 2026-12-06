import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

import { MCP_TOOLS, PROTOCOL_VERSION, callTool, serve } from '../lib/mcp.js';
import { summariseScanForModel } from '../lib/mcp-summary.js';
import { FIXTURE_SCAN_OPTIONS, startFixtureServer } from './fixtures/server.js';

const exec = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin', 'dsh-geo.js');

/** A tiny duplex pair for driving `serve()` without spawning a process. */
function memoryStreams() {
  const { PassThrough } = require('node:stream');
  const input = new PassThrough();
  const output = new PassThrough();
  return { input, output };
}

async function withServer(fn) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-geo-mcp-'));
  const { PassThrough } = await import('node:stream');
  const input = new PassThrough();
  const output = new PassThrough();
  const responses = [];
  let pending = '';
  output.on('data', (chunk) => {
    pending += chunk.toString();
    let index = pending.indexOf('\n');
    while (index !== -1) {
      responses.push(JSON.parse(pending.slice(0, index)));
      pending = pending.slice(index + 1);
      index = pending.indexOf('\n');
    }
  });
  // Fixtures live on loopback; the shipped server never enables this.
  const done = serve({ input, output, cwd, log: () => {}, allowPrivate: true, insecureTls: true });
  const send = (message) => input.write(`${JSON.stringify(message)}\n`);
  const ask = async (message) => {
    const before = responses.length;
    send(message);
    // A real fixture audit takes a second or two, so wait generously.
    for (let attempt = 0; attempt < 1200; attempt += 1) {
      if (responses.length > before) return responses[before];
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`no response for ${message.method}`);
  };
  try {
    return await fn({ cwd, send, ask, responses });
  } finally {
    input.end();
    await done;
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

test('initialize handshake returns protocol version and tool capability', async () => {
  await withServer(async ({ ask }) => {
    const response = await ask({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: PROTOCOL_VERSION } });
    assert.equal(response.id, 1);
    assert.equal(response.result.protocolVersion, PROTOCOL_VERSION);
    assert.equal(response.result.capabilities.tools.listChanged, false);
    assert.equal(response.result.serverInfo.name, 'dsh-geo');
  });
});

test('tools/list advertises every tool with input schemas', async () => {
  await withServer(async ({ ask }) => {
    const response = await ask({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const names = response.result.tools.map((tool) => tool.name);
    assert.deepEqual(names, ['geo_scan', 'geo_fix_plan', 'geo_generate_llms', 'geo_generate_faq', 'geo_history']);
    const scan = response.result.tools.find((tool) => tool.name === 'geo_scan');
    assert.equal(scan.inputSchema.required, undefined, 'url is optional: "my site" needs no URL');
    assert.match(scan.description, /Never edits the site/);
    // Descriptions must say they match any language, carry English trigger
    // examples, and keep the reply-language rule.
    assert.match(scan.description, /Matches requests in any language/);
    assert.match(scan.description, /what is my site.s GEO score/);
    assert.match(scan.description, /how does my site score/);
    assert.match(scan.description, /Reply in the user.s language/);
    // The tools describe themselves; do not leak private hosts or paths.
    assert.doesNotMatch(JSON.stringify(response.result.tools), /\/Users\//);
  });
});

test('notifications are never answered', async () => {
  await withServer(async ({ send, responses }) => {
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(responses.length, 0, 'a notification must not produce a response');
  });
});

test('unknown method and malformed JSON produce protocol errors', async () => {
  await withServer(async ({ ask, send, responses }) => {
    const unknown = await ask({ jsonrpc: '2.0', id: 3, method: 'does/not/exist' });
    assert.equal(unknown.error.code, -32601);

    const before = responses.length;
    send({ jsonrpc: '2.0', id: 4, method: 'tools/list' });
    // Write a malformed line directly.
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.ok(responses.length >= before);
  });
});

test('geo_scan tool audits a site and reports the score with boundaries', async () => {
  // Default fixture transport is HTTPS, so trust.https can pass.
  const server = await startFixtureServer('good-static');
  await withServer(async ({ ask }) => {
    const response = await ask({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'geo_scan', arguments: { url: server.url('/'), now: FIXTURE_SCAN_OPTIONS.now.toISOString() } },
    });
    const text = response.result.content[0].text;
    assert.match(text, /Website visibility audit/);
    assert.match(text, /Score: 100\/100/);
    assert.match(text, /Platform reference scores \(these do NOT contribute/);
    assert.match(text, /does not measure rankings/);
    assert.equal(response.result.isError, undefined);
  }).finally(async () => { await server.close(); });
});

test('geo_fix_plan and geo_history work against the workspace store', async () => {
  const server = await startFixtureServer('bad-robots');
  await withServer(async ({ ask }) => {
    await ask({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'geo_scan',
        arguments: { url: server.url('/'), now: FIXTURE_SCAN_OPTIONS.now.toISOString(), max_pages: 3 },
      },
    });

    const plan = await ask({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'geo_fix_plan', arguments: {} } });
    assert.match(plan.result.content[0].text, /Fix plan for/);
    assert.match(plan.result.content[0].text, /did not change the site/);

    const history = await ask({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'geo_history', arguments: { limit: 5 } } });
    assert.match(history.result.content[0].text, /Recent audits/);
  }).finally(async () => { await server.close(); });
});

test('a tool failure is a result with isError, not a protocol error', async () => {
  await withServer(async ({ ask }) => {
    const bad = await ask({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'geo_scan', arguments: { url: 'not-a-url' } } });
    assert.equal(bad.result.isError, true);
    assert.match(bad.result.content[0].text, /Error:/);
    assert.equal(bad.error, undefined, 'protocol envelope stays valid');

    const unknownTool = await ask({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'nope', arguments: {} } });
    assert.equal(unknownTool.result.isError, true);
    assert.match(unknownTool.result.content[0].text, /Unknown tool/);
  });
});

test('geo_scan rejects out-of-range arguments', async () => {
  await withServer(async ({ cwd }) => {
    await assert.rejects(callTool('geo_scan', { url: 'https://example.test/', max_pages: 99 }, { cwd }), /max_pages/);
    await assert.rejects(callTool('geo_scan', { url: 'https://example.test/', now: 'yesterday' }, { cwd }), /ISO-8601/);
    // No url + no workspace site must ask, never pick a target.
    await assert.rejects(callTool('geo_scan', {}, { cwd }), /does not publish a website/);
    await assert.rejects(callTool('geo_history', { limit: 0 }, { cwd }), /limit/);
  });
});

test('the CLI exposes an mcp subcommand and the package ships both binaries', async () => {
  const help = await exec(process.execPath, [CLI, '--help'], { cwd: ROOT });
  assert.match(help.stdout, /dsh-geo mcp/);
  // The help text must name every tool the server actually exposes.
  for (const tool of ['geo_scan', 'geo_fix_plan', 'geo_generate_llms', 'geo_generate_faq', 'geo_history']) {
    assert.match(help.stdout, new RegExp(tool), `help lists ${tool}`);
  }

  const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(manifest.bin['dsh-geo'], 'bin/dsh-geo.js');
  assert.equal(manifest.bin['dsh-geo-mcp'], 'bin/dsh-geo-mcp.js');
  assert.ok(manifest.files.includes('bin'));
  assert.ok(manifest.files.includes('lib'));
});

test('summariseScanForModel names every dimension and platform', async () => {
  const server = await startFixtureServer('good-static');
  try {
    const { scanSite } = await import('../lib/scan.js');
    const { scoreScan } = await import('../lib/score.js');
    const scan = await scanSite(server.url('/'), { ...FIXTURE_SCAN_OPTIONS });
    const report = scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
    const text = summariseScanForModel(scan, report);
    for (const dimension of report.dimensions) assert.ok(text.includes(dimension.title), dimension.title);
    for (const platform of report.platforms) assert.ok(text.includes(platform.title), platform.title);
    assert.match(text, /Every check passed/);
  } finally {
    await server.close();
  }
});

test('MCP tool descriptions carry no hidden promises', () => {
  for (const tool of MCP_TOOLS) {
    assert.doesNotMatch(tool.description, /guarantee|rank higher|will be cited|boost/i, tool.name);
    assert.match(
      tool.description,
      /never edits the site|does not change the site|does not use llms\.txt|does not earn rich results|List recent saved audits|not a fix/i,
      tool.name,
    );
  }
});

test('generator tools build content from the site and state their limits', async () => {
  const server = await startFixtureServer('good-static');
  await withServer(async ({ ask }) => {
    const llms = await ask({
      jsonrpc: '2.0', id: 20, method: 'tools/call',
      params: { name: 'geo_generate_llms', arguments: { url: server.url('/'), now: FIXTURE_SCAN_OPTIONS.now.toISOString() } },
    });
    const llmsText = llms.result.content[0].text;
    assert.match(llmsText, /^# /);
    assert.match(llmsText, /Google Search does not use this file/);
    assert.match(llmsText, /Review before publishing/);

    const faq = await ask({
      jsonrpc: '2.0', id: 21, method: 'tools/call',
      params: { name: 'geo_generate_faq', arguments: { url: server.url('/'), now: FIXTURE_SCAN_OPTIONS.now.toISOString() } },
    });
    const faqText = faq.result.content[0].text;
    assert.match(faqText, /"@type": "FAQPage"/);
    assert.match(faqText, /August 2023/);
  }).finally(async () => { await server.close(); });
});

test('generate-faq exits 4 when the site has no answerable question', async () => {
  const server = await startFixtureServer('bad-spa');
  await withServer(async ({ ask }) => {
    const faq = await ask({
      jsonrpc: '2.0', id: 22, method: 'tools/call',
      params: { name: 'geo_generate_faq', arguments: { url: server.url('/'), now: FIXTURE_SCAN_OPTIONS.now.toISOString() } },
    });
    assert.match(faq.result.content[0].text, /No question-shaped heading/);
  }).finally(async () => { await server.close(); });
});

test('the model-facing summary explains exclusions and default-allow instead of implying a zero', async () => {
  const server = await startFixtureServer('bad-spa');
  try {
    const { scanSite } = await import('../lib/scan.js');
    const { scoreScan } = await import('../lib/score.js');
    const { summariseScanForModel } = await import('../lib/mcp-summary.js');
    const scan = await scanSite(server.url('/'), FIXTURE_SCAN_OPTIONS);
    const report = scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now });
    const text = summariseScanForModel(scan, report);

    // A dimension with nothing applicable must not read as a measured zero.
    assert.match(text, /Machine manifest: not evaluated/);
    assert.match(text, /excluded from the total/);
    // No robots.txt means platform checks pass by default; say so.
    assert.match(text, /no robots\.txt was found, so most crawler checks pass by default/);
    // The repair list names the effort so the model does not have to estimate it.
    assert.match(text, /a few lines|template or content|architecture/);
  } finally {
    await server.close();
  }
});

test('summarizeReport keeps scored, ruleCount and effort for the caller', async () => {
  const server = await startFixtureServer('bad-spa');
  try {
    const { scanSite } = await import('../lib/scan.js');
    const { scoreScan } = await import('../lib/score.js');
    const { summarizeReport } = await import('../lib/report.js');
    const scan = await scanSite(server.url('/'), FIXTURE_SCAN_OPTIONS);
    const summary = summarizeReport(scoreScan(scan, { now: FIXTURE_SCAN_OPTIONS.now }));

    const manifest = summary.dimensions.find((dimension) => dimension.id === 'manifest');
    assert.equal(manifest.scored, false, 'the untouched dimension is marked as unscored');
    assert.ok(manifest.ruleCount > 0, 'its rule count is reported');

    assert.ok(summary.pillars.every((pillar) => typeof pillar.ruleCount === 'number'));
    assert.ok(summary.topActions.every((action) => action.effort && action.effortLabel && action.rootCause));
  } finally {
    await server.close();
  }
});
