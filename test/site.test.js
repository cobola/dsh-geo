import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { inferSiteUrl } from '../lib/site.js';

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
    assert.deepEqual(site, { url: 'https://declared.test/', source: '.dsh-geo/site.json' });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('a plain site file also works', async () => {
  const cwd = await workspace({ '.dsh-geo/site': 'https://plain.test/\n' });
  try {
    assert.deepEqual(await inferSiteUrl(cwd), { url: 'https://plain.test/', source: '.dsh-geo/site' });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('package.json homepage is used when nothing more explicit exists', async () => {
  const cwd = await workspace({ 'package.json': JSON.stringify({ homepage: 'https://homepage.test/' }) });
  try {
    assert.deepEqual(await inferSiteUrl(cwd), { url: 'https://homepage.test/', source: 'package.json homepage' });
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
    assert.deepEqual(await inferSiteUrl(cwd), { url: 'https://git.example.test/team/site', source: 'package.json repository' });
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
});

test('CNAME resolves a Pages custom domain', async () => {
  const cwd = await workspace({ CNAME: 'www.example.test\n' });
  try {
    assert.deepEqual(await inferSiteUrl(cwd), { url: 'https://www.example.test/', source: 'CNAME' });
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
