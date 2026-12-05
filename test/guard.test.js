/**
 * Transport and robots guard tests: the hard safety constraints must fail
 * closed, and HTTP semantics (non-2xx results, redirects, caps, timeouts) must
 * stay predictable.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { FetchError, createTransport, decodeBody, isBlockedAddress, validateDestination } from '../lib/fetch.js';
import {
  AI_CRAWLER_BEHAVIOR, AI_CRAWLER_ROLE, AI_CRAWLERS, aiCrawlerPolicy, blocksEverything, crawlDelayMs, isAllowed,
  parseRobots,
} from '../lib/robots.js';
import { startFixtureServer } from './fixtures/server.js';

const exec = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DNS = async () => [{ address: '93.184.216.34', family: 4 }];

test('blocked address ranges cover loopback, private, CGNAT and metadata', () => {
  const blocked = [
    '127.0.0.1', '10.0.0.1', '172.16.5.4', '192.168.1.1', '169.254.169.254',
    '100.100.100.200', '100.64.0.1', '198.18.0.1', '0.0.0.0', '224.0.0.1',
    '192.88.99.1',
    '::1', '::', 'fd00:ec2::254', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1',
    '64:ff9b::7f00:1', '2002:7f00:1::', 'fec0::1',
  ];
  for (const address of blocked) assert.equal(isBlockedAddress(address), true, address);
  for (const address of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2606:4700::1111']) {
    assert.equal(isBlockedAddress(address), false, address);
  }
});

test('validateDestination refuses non-http, credentials, private hosts, ports and private DNS answers', async () => {
  const cases = [
    ['ftp://example.com/file', 'FETCH_INVALID_URL'],
    ['http://user:pass@example.com/', 'FETCH_INVALID_URL'],
    ['http://localhost/', 'FETCH_BLOCKED_HOST'],
    ['http://metadata.google.internal/', 'FETCH_BLOCKED_METADATA'],
    ['http://example.com:22/', 'FETCH_BLOCKED_PORT'],
    ['http://127.0.0.1/', 'FETCH_BLOCKED_ADDRESS'],
    ['http://169.254.169.254/latest/meta-data/', 'FETCH_BLOCKED_METADATA'],
    ['http://100.100.100.200/', 'FETCH_BLOCKED_METADATA'],
    ['http://[::1]/', 'FETCH_BLOCKED_ADDRESS'],
  ];
  for (const [url, code] of cases) {
    await assert.rejects(validateDestination(url), (error) => {
      assert.ok(error instanceof FetchError);
      assert.equal(error.code, code, url);
      return true;
    });
  }

  await assert.rejects(
    validateDestination('https://rebind.example/', {
      dnsLookup: async () => [{ address: '10.1.2.3', family: 4 }],
    }),
    (error) => error.code === 'FETCH_BLOCKED_ADDRESS',
  );

  const validated = await validateDestination('https://public.example/', { dnsLookup: PUBLIC_DNS });
  assert.equal(validated.address, '93.184.216.34');
  assert.equal(validated.url.href, 'https://public.example/');

  // Loopback is reachable only when the caller explicitly opts in (tests/local audits).
  const local = await validateDestination('http://127.0.0.1/', { allowPrivate: true });
  assert.equal(local.address, '127.0.0.1');
});

test('cloud metadata stays blocked even when private targets are enabled', async () => {
  for (const url of ['http://169.254.169.254/latest/meta-data/', 'http://100.100.100.200/', 'http://metadata.google.internal/']) {
    await assert.rejects(validateDestination(url, { allowPrivate: true }), (error) => error.code === 'FETCH_BLOCKED_METADATA');
  }
  const resolved = await validateDestination('http://localhost/', { allowPrivate: true });
  assert.ok(['127.0.0.1', '::1'].includes(resolved.address), resolved.address);
});

test('transport caps bodies, follows redirects, reports non-2xx and times out', async () => {
  const server = await startFixtureServer('bad-spa', {
    routes: {
      '/big': { body: 'x'.repeat(5000), type: 'text/plain' },
      '/gzip': { body: 'compressed payload '.repeat(100), type: 'text/plain', gzip: true },
      '/gzip-big': { body: 'compressed payload '.repeat(1000), type: 'text/plain', gzip: true },
      '/slow': { body: 'too late', delayMs: 250 },
      '/go': { status: 302, headers: { location: '/index.html' }, body: '' },
      '/loop': { status: 302, headers: { location: '/loop' }, body: '' },
      '/bad-redirect': { status: 302, headers: { location: 'http://[invalid/' }, body: '' },
    },
  });
  const transport = createTransport({
    allowPrivate: true,
    insecureTls: true,
    rateLimitMs: 0,
    maxRedirects: 2,
  });

  try {
    const big = await transport.fetch(server.url('/big'), { maxBytes: 100 });
    assert.equal(big.status, 200);
    assert.equal(big.bytes, 100);
    assert.equal(big.truncated, true);

    const gzip = await transport.fetch(server.url('/gzip'));
    assert.equal(gzip.status, 200);
    assert.ok(gzip.body.startsWith('compressed payload'));
    const gzipBig = await transport.fetch(server.url('/gzip-big'), { maxBytes: 50 });
    assert.equal(gzipBig.bytes, 50);
    assert.equal(gzipBig.truncated, true);

    const redirect = await transport.fetch(server.url('/go'));
    assert.equal(redirect.status, 200);
    assert.equal(redirect.url, server.url('/index.html'));
    assert.equal(redirect.redirects.length, 1);

    const missing = await transport.fetch(server.url('/nope'));
    assert.equal(missing.status, 404);
    assert.equal(missing.body, 'Not found');

    await assert.rejects(transport.fetch(server.url('/slow'), { timeoutMs: 30 }), (error) => error.code === 'FETCH_TIMEOUT');
    await assert.rejects(transport.fetch(server.url('/loop')), (error) => error.code === 'FETCH_TOO_MANY_REDIRECTS');
    await assert.rejects(transport.fetch(server.url('/bad-redirect')), (error) => error.code === 'FETCH_INVALID_REDIRECT');
  } finally {
    await server.close();
  }
});

test('robots parser: UA selection, longest match, Allow ties, sitemaps and AI policy', () => {
  const robots = parseRobots([
    'User-agent: *',
    'Disallow: /private/',
    'Allow: /private/ok',
    'Crawl-delay: 2',
    'Sitemap: https://site.test/sitemap.xml',
    '',
    'User-agent: GPTBot',
    'Disallow: /',
    '',
    'User-agent: ClaudeBot',
    'Disallow: /drafts$',
    'Allow: /drafts/public',
  ].join('\n'));

  assert.equal(robots.sitemaps.length, 1);
  assert.equal(crawlDelayMs(robots, 'DSHGeoBot/0.1'), 2000);
  assert.equal(isAllowed(robots, 'https://site.test/', 'DSHGeoBot/0.1'), true);
  assert.equal(isAllowed(robots, 'https://site.test/private/x', 'DSHGeoBot/0.1'), false);
  assert.equal(isAllowed(robots, 'https://site.test/private/ok/1', 'DSHGeoBot/0.1'), true);
  assert.equal(isAllowed(robots, 'https://site.test/', 'GPTBot'), false);
  assert.equal(isAllowed(robots, 'https://site.test/drafts', 'ClaudeBot'), false);
  assert.equal(isAllowed(robots, 'https://site.test/drafts/public/1', 'ClaudeBot'), true);
  assert.equal(blocksEverything(robots), false);

  const policy = aiCrawlerPolicy(robots, '/');
  assert.equal(policy.find((entry) => entry.agent === 'gptbot').status, 'deny');
  assert.equal(policy.find((entry) => entry.agent === 'claudebot').status, 'allow');
  assert.equal(policy.find((entry) => entry.agent === 'perplexitybot').status, 'unmentioned');

  const queryRules = parseRobots('User-agent: *\nDisallow: /*?\nAllow: /search?q=\n');
  assert.equal(isAllowed(queryRules, 'https://site.test/search', 'DSHGeoBot/0.1'), true);
  assert.equal(isAllowed(queryRules, 'https://site.test/search?q=geo', 'DSHGeoBot/0.1'), true);
  assert.equal(isAllowed(queryRules, 'https://site.test/list?page=2', 'DSHGeoBot/0.1'), false);
  assert.equal(blocksEverything(queryRules), false);

  const literalQuestion = parseRobots('User-agent: *\nDisallow: /page?print=1\n');
  assert.equal(isAllowed(literalQuestion, 'https://site.test/page?print=1', 'DSHGeoBot/0.1'), false);
  assert.equal(isAllowed(literalQuestion, 'https://site.test/pagprint=1', 'DSHGeoBot/0.1'), true);

  const tokenRobots = parseRobots('User-agent: bot\nDisallow: /\n\nUser-agent: *\nAllow: /\n');
  assert.equal(isAllowed(tokenRobots, 'https://site.test/', 'DSHGeoBot/0.1'), true);
  assert.equal(isAllowed(tokenRobots, 'https://site.test/', 'somebot/1.0'), true);
  assert.equal(isAllowed(tokenRobots, 'https://site.test/', 'bot/1.0'), false);

  const blocked = parseRobots('User-agent: *\nDisallow: /\n');
  assert.equal(blocksEverything(blocked), true);
  assert.equal(isAllowed(blocked, 'https://site.test/about', 'DSHGeoBot/0.1'), false);
});
test('environment proxies cannot replace the pinned socket', async () => {
  const target = await startFixtureServer('bad-spa');
  const proxyHits = [];
  const sink = http.createServer((request, response) => {
    proxyHits.push(request.url);
    response.writeHead(502, { 'content-type': 'text/plain' });
    response.end('proxy');
  });
  sink.on('connect', (request, socket) => {
    proxyHits.push(`CONNECT ${request.url}`);
    socket.destroy();
  });
  await new Promise((resolve) => sink.listen(0, '127.0.0.1', resolve));
  const proxy = `http://127.0.0.1:${sink.address().port}`;

  const script = `
    import { createTransport } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'lib', 'fetch.js')).href)};
    const transport = createTransport({ allowPrivate: true, insecureTls: true, rateLimitMs: 0 });
    const response = await transport.fetch(${JSON.stringify(target.url('/'))});
    process.stdout.write(JSON.stringify({ status: response.status, marker: response.body.includes('Nova App') }));
  `;

  try {
    const { stdout } = await exec(process.execPath, ['--input-type=module', '-e', script], {
      cwd: ROOT,
      env: {
        ...process.env,
        NODE_USE_ENV_PROXY: '1',
        HTTP_PROXY: proxy,
        HTTPS_PROXY: proxy,
        http_proxy: proxy,
        https_proxy: proxy,
        NO_PROXY: '',
        no_proxy: '',
      },
    });
    const result = JSON.parse(stdout);
    assert.equal(result.status, 200);
    assert.equal(result.marker, true);
    assert.deepEqual(proxyHits, []);
    assert.ok(target.requests.some((request) => request.path === '/'));
  } finally {
    await new Promise((resolve) => sink.close(resolve));
    await target.close();
  }
});

test('invalid header values fail as FetchError instead of crashing later', async () => {
  const transport = createTransport({
    allowPrivate: true,
    insecureTls: true,
    rateLimitMs: 0,
    timeoutMs: 80,
    userAgent: 'GEO 体检机器人',
  });
  await assert.rejects(transport.fetch('http://127.0.0.1:9/'), (error) => {
    assert.ok(error instanceof FetchError);
    assert.equal(error.code, 'FETCH_INVALID_REQUEST');
    return true;
  });
  // The orphaned-deadline bug used to throw a ReferenceError here.
  await new Promise((resolve) => setTimeout(resolve, 150));
});

test('body decoding honours header charset, BOM and <meta charset>', () => {
  const gbkText = Buffer.from([0xd6, 0xd0, 0xce, 0xc4]); // 中文
  const metaGbk = Buffer.concat([Buffer.from('<meta charset="gbk"><p>'), gbkText, Buffer.from('</p>')]);
  assert.match(decodeBody(metaGbk, 'text/html'), /中文/);

  const headered = Buffer.concat([Buffer.from('<p>'), gbkText, Buffer.from('</p>')]);
  assert.match(decodeBody(headered, 'text/html; charset=gbk'), /中文/);

  assert.equal(decodeBody(Buffer.from([0xef, 0xbb, 0xbf, 0x68, 0x65, 0x6c, 0x6c, 0x6f]), 'text/plain'), 'hello');
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('你好', 'utf16le')]);
  assert.equal(decodeBody(utf16, 'text/html'), '你好');
});

test('every audited AI crawler carries a documented role, with no silent gaps', () => {
  for (const agent of AI_CRAWLERS) {
    assert.ok(AI_CRAWLER_ROLE[agent], `${agent} has no role and would be silently ignored`);
    assert.ok(
      ['search', 'training', 'fetcher', 'unspecified'].includes(AI_CRAWLER_ROLE[agent]),
      `${agent} has an unknown role: ${AI_CRAWLER_ROLE[agent]}`,
    );
  }
  for (const agent of Object.keys(AI_CRAWLER_BEHAVIOR)) {
    assert.ok(AI_CRAWLERS.includes(agent), `behavior note for an unaudited agent: ${agent}`);
  }
  // Apple's plain crawler powers Spotlight/Siri/Safari search; only the
  // -Extended token is a training signal.
  assert.equal(AI_CRAWLER_ROLE.applebot, 'search');
  assert.equal(AI_CRAWLER_ROLE['applebot-extended'], 'training');
});

test('unnamed crawlers inherit the * group, including a blanket Disallow', () => {
  const blanket = aiCrawlerPolicy(parseRobots('User-agent: *\nDisallow: /\n'), '/');
  assert.ok(blanket.every((entry) => entry.status === 'unmentioned'));
  assert.ok(blanket.every((entry) => entry.allowed === false), 'a blanket Disallow blocks unnamed crawlers too');

  const partial = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: OAI-SearchBot\nAllow: /');
  const byAgent = new Map(aiCrawlerPolicy(partial, '/').map((entry) => [entry.agent, entry]));
  assert.equal(byAgent.get('oai-searchbot').allowed, true, 'the named allow applies');
  assert.equal(byAgent.get('claude-searchbot').allowed, false, 'the * group still denies the rest');
  assert.equal(byAgent.get('applebot').allowed, false);
});
