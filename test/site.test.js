import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { inferSiteUrl, rememberSiteUrl } from '../lib/site.js';

async function workspace(files = {}) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-geo-site-'));
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(cwd, name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content, 'utf8');
  }
  return cwd;
}

test('an explicit site file always wins over package metadata', async () => {
  const cwd = await workspace({
    '.dsh-geo/site.json': JSON.stringify({ url: 'https://declared.test/' }),
    'package.json': JSON.stringify({ homepage: 'https://from-manifest.test/' }),
  });
  try {
    const site = await inferSiteUrl(cwd);
    assert.deepEqual(site, { url: 'https://declared.test/', source: '.dsh-geo/site.json', confidence: 'high' });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('a plain site file also works', async () => {
  const cwd = await workspace({ '.dsh-geo/site': 'https://plain.test/\n' });
  try {
    assert.deepEqual(await inferSiteUrl(cwd), { url: 'https://plain.test/', source: '.dsh-geo/site', confidence: 'high' });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('package.json homepage is used when nothing more explicit exists', async () => {
  const cwd = await workspace({ 'package.json': JSON.stringify({ homepage: 'https://homepage.test/' }) });
  try {
    assert.deepEqual(await inferSiteUrl(cwd), { url: 'https://homepage.test/', source: 'package.json homepage', confidence: 'low' });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('a non-GitHub code-host repository URL is not treated as the site', async () => {
  // GitHub repos derive a Pages URL (covered below); other code hosts have no
  // convention to infer, so they resolve to nothing rather than a wrong site.
  for (const repo of ['git+https://gitlab.com/x/y.git', 'https://bitbucket.org/x/y.git']) {
    const cwd = await workspace({ 'package.json': JSON.stringify({ repository: { url: repo } }) });
    try {
      assert.equal(await inferSiteUrl(cwd), null, `${repo} must not resolve`);
    } finally {
      await fs.rm(cwd, { recursive: true, force: true });
    }
  }
});

test('a repository URL on a non-code host is accepted', async () => {
  const cwd = await workspace({ 'package.json': JSON.stringify({ repository: 'https://git.example.test/team/site' }) });
  try {
    assert.deepEqual(await inferSiteUrl(cwd), { url: 'https://git.example.test/team/site', source: 'package.json repository', confidence: 'low' });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('CNAME resolves a Pages custom domain', async () => {
  const cwd = await workspace({ CNAME: 'www.example.test\n' });
  try {
    assert.deepEqual(await inferSiteUrl(cwd), { url: 'https://www.example.test/', source: 'CNAME', confidence: 'high' });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('an empty workspace resolves to nothing rather than a default site', async () => {
  const cwd = await workspace();
  try {
    assert.equal(await inferSiteUrl(cwd), null, 'there must be no fallback site');
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('malformed metadata is ignored instead of crashing', async () => {
  const cwd = await workspace({
    '.dsh-geo/site.json': '{not json',
    'package.json': 'also not json',
    CNAME: 'not a host name',
  });
  try {
    assert.equal(await inferSiteUrl(cwd), null);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('non-http schemes are rejected', async () => {
  const cwd = await workspace({ '.dsh-geo/site.json': JSON.stringify({ url: 'ftp://files.test/' }) });
  try {
    assert.equal(await inferSiteUrl(cwd), null);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('a code-host homepage is skipped, and a GitHub repo derives its Pages URL', async () => {
  const cwd = await workspace({
    'package.json': JSON.stringify({
      homepage: 'https://github.com/cobola/dsh-geo#readme',
      repository: { url: 'git+https://github.com/cobola/dsh-geo.git' },
    }),
  });
  try {
    assert.deepEqual(await inferSiteUrl(cwd), {
      url: 'https://cobola.github.io/dsh-geo/',
      source: 'package.json repository (GitHub Pages convention)',
      confidence: 'low',
    }, 'auditing a repository page is not the same as auditing the site');
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('a non-GitHub repository gets no derived Pages URL', async () => {
  const cwd = await workspace({
    'package.json': JSON.stringify({ repository: { url: 'https://gitlab.com/team/site.git' } }),
  });
  try {
    assert.equal(await inferSiteUrl(cwd), null, 'do not guess a deployment URL');
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('rememberSiteUrl writes package.json when the project has one', async () => {
  const cwd = await workspace({
    'package.json': JSON.stringify({ name: 'my-site', version: '1.0.0', scripts: { dev: 'vite' } }, null, 2),
  });
  try {
    const written = await rememberSiteUrl(cwd, 'https://journal123.com/');
    assert.deepEqual(written, { path: 'package.json', source: 'package.json dshGeo.site' });

    const manifest = JSON.parse(await fs.readFile(path.join(cwd, 'package.json'), 'utf8'));
    assert.deepEqual(manifest.dshGeo, { site: 'https://journal123.com/' });
    // Everything else survives untouched.
    assert.equal(manifest.name, 'my-site');
    assert.deepEqual(manifest.scripts, { dev: 'vite' });

    // And it round-trips through resolution with high confidence.
    assert.deepEqual(await inferSiteUrl(cwd), {
      url: 'https://journal123.com/',
      source: 'package.json dshGeo.site',
      confidence: 'high',
    });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('rememberSiteUrl falls back to .dsh-geo when there is no package.json', async () => {
  const cwd = await workspace();
  try {
    const written = await rememberSiteUrl(cwd, 'https://plain-site.test/');
    assert.deepEqual(written, { path: '.dsh-geo/site.json', source: '.dsh-geo/site.json' });
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(cwd, '.dsh-geo', 'site.json'), 'utf8')), {
      url: 'https://plain-site.test/',
    });
    assert.deepEqual(await inferSiteUrl(cwd), {
      url: 'https://plain-site.test/',
      source: '.dsh-geo/site.json',
      confidence: 'high',
    });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('a project that publishes no site resolves to nothing', async () => {
  // A library: name, main, no homepage, no repo, no CNAME, no server config.
  const cwd = await workspace({ 'package.json': JSON.stringify({ name: 'some-lib', main: 'index.js' }) });
  try {
    assert.equal(await inferSiteUrl(cwd), null);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('nginx server_name outranks package metadata', async () => {
  const cwd = await workspace({
    'package.json': JSON.stringify({ homepage: 'https://from-homepage.test/' }),
    'deploy/nginx.conf': 'server {\n  listen 80;\n  server_name journal123.com www.journal123.com;\n  root /var/www/site;\n}\n',
  });
  try {
    assert.deepEqual(await inferSiteUrl(cwd), {
      url: 'https://journal123.com/',
      source: 'nginx server_name',
      confidence: 'high',
    });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('a Caddyfile site address is used when there is no nginx', async () => {
  const cwd = await workspace({ Caddyfile: 'journal123.com {\n  root * /srv\n  file_server\n}\n' });
  try {
    assert.deepEqual(await inferSiteUrl(cwd), {
      url: 'https://journal123.com/',
      source: 'caddy site address',
      confidence: 'high',
    });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});
