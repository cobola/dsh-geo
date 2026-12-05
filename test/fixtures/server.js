/**
 * HTTPS static server used by the fixture tests.
 *
 * The fixtures are served over TLS (self-signed cert under ./certs) so the
 * scan engine exercises exactly the same transport, redirect, header and
 * canonical logic it uses against a real site. Text responses substitute
 * `{{ORIGIN}}` with the ephemeral https origin, which keeps robots.txt,
 * sitemaps, canonicals and JSON-LD absolute without hard-coding a port.
 */

import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import https from 'node:https';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CERT_DIR = path.join(HERE, 'certs');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};

const TEXTUAL = new Set(['.html', '.htm', '.txt', '.md', '.xml', '.json', '.js', '.css', '.svg']);

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function template(body, origin) {
  return body
    .replaceAll('{{ORIGIN}}', origin)
    .replaceAll('{{LOCALHOST_ORIGIN}}', origin.replace('127.0.0.1', 'localhost'));
}

async function loadFixtureConfig(root) {
  return readJson(path.join(root, 'fixture.json'), {});
}

/**
 * @param {string} fixtureName Directory under test/fixtures.
 * @param {{headers?: object, routes?: object, protocol?: 'https'|'http'}} [overrides]
 */
export async function startFixtureServer(fixtureName, overrides = {}) {
  const root = path.resolve(HERE, fixtureName);
  const fixtureConfig = await loadFixtureConfig(root);
  const config = {
    headers: { ...(fixtureConfig.headers ?? {}), ...(overrides.headers ?? {}) },
    routes: { ...(fixtureConfig.routes ?? {}), ...(overrides.routes ?? {}) },
  };

  const useHttp = overrides.protocol === 'http';
  const [key, cert] = useHttp
    ? [null, null]
    : await Promise.all([
      fs.readFile(path.join(CERT_DIR, 'fixture-key.pem')),
      fs.readFile(path.join(CERT_DIR, 'fixture-cert.pem')),
    ]);

  const requests = [];
  const handler = async (request, response) => {
    const requestUrl = new URL(request.url ?? '/', 'https://fixture.local');
    const pathname = decodeURIComponent(requestUrl.pathname);
    const userAgent = String(request.headers['user-agent'] ?? '');
    const record = { method: request.method, path: pathname, status: 0, userAgent };
    requests.push(record);

    const send = (status, body, type, extraHeaders = {}) => {
      record.status = status;
      const headers = { ...config.headers, ...extraHeaders };
      for (const [key, value] of Object.entries(headers)) {
        if (typeof value === 'string') headers[key] = template(value, origin);
      }
      response.writeHead(status, {
        'content-type': type,
        'content-length': Buffer.byteLength(body),
        'cache-control': 'no-store',
        ...headers,
      });
      response.end(body);
    };

    const route = config.routes[pathname];
    if (route) {
      // Optional per-user-agent overrides: the same path can answer a bot with a
      // block and a browser with the page, which is how WAF rules behave.
      let effective = route;
      if (Array.isArray(route.agents)) {
        const matched = route.agents.find((entry) => userAgent.toLowerCase().includes(String(entry.match).toLowerCase()));
        if (matched) effective = { ...route, ...matched };
      }
      if (effective.delayMs) await new Promise((resolve) => setTimeout(resolve, effective.delayMs));
      let body = template(String(effective.body ?? ''), origin);
      const headers = { ...(effective.headers ?? {}) };
      if (effective.gzip) {
        body = zlib.gzipSync(Buffer.from(body));
        headers['content-encoding'] = 'gzip';
      }
      send(effective.status ?? 200, body, effective.type ?? 'text/plain; charset=utf-8', headers);
      return;
    }

    let relative = pathname.replace(/^\/+/, '');
    if (relative === '' || pathname.endsWith('/')) relative = path.join(relative, 'index.html');
    const target = path.resolve(root, relative);
    if (!target.startsWith(root + path.sep) && target !== root) {
      send(403, 'Forbidden', 'text/plain; charset=utf-8');
      return;
    }

    let filePath = target;
    try {
      const stat = await fs.stat(filePath);
      if (stat.isDirectory()) filePath = path.join(filePath, 'index.html');
    } catch {
      send(404, 'Not found', 'text/plain; charset=utf-8');
      return;
    }

    let body;
    try {
      body = await fs.readFile(filePath);
    } catch {
      send(404, 'Not found', 'text/plain; charset=utf-8');
      return;
    }

    const extension = path.extname(filePath).toLowerCase();
    const type = CONTENT_TYPES[extension] ?? 'application/octet-stream';
    if (TEXTUAL.has(extension)) body = template(body.toString('utf8'), origin);
    send(200, body, type);
  };
  const server = useHttp ? http.createServer(handler) : https.createServer({ key, cert }, handler);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const { port } = server.address();
  const origin = `${useHttp ? 'http' : 'https'}://127.0.0.1:${port}`;

  return {
    root,
    origin,
    port,
    requests,
    url: (pathname = '/') => `${origin}${pathname.startsWith('/') ? pathname : `/${pathname}`}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/** Scan options that let tests reach the loopback fixture server. */
export const FIXTURE_SCAN_OPTIONS = {
  allowPrivate: true,
  insecureTls: true,
  rateLimitMs: 0,
  maxPages: 6,
  now: new Date('2026-06-15T00:00:00.000Z'),
};