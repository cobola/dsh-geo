import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { Config } from '../index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('manifest exposes the client half, icon, locales and runtime files', async () => {
  const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(manifest.name, '@cobola/dsh-geo');
  assert.equal(manifest.exports['./client'], './client.js');
  assert.equal(manifest.exports['./icon'], './icon.svg');
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json');
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(manifest.dsh.client.platform, 'web');
  assert.equal(manifest.dsh.client.immediately, true);
  assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-settings'));
  for (const entry of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'lib', 'bin', 'locale/*.json', 'docs']) {
    assert.ok(manifest.files.includes(entry), `files missing ${entry}`);
  }
  assert.ok(manifest.dependencies['@deepseek-ai/schemastery']);
});

test('locale metadata provides titles and descriptions for both languages', async () => {
  for (const [language, expected] of [['zh', '网站可见性体检'], ['en', 'Website visibility audit']]) {
    const locale = JSON.parse(await fs.readFile(path.join(ROOT, 'locale', `${language}.json`), 'utf8'));
    assert.equal(locale.meta.title, expected);
    assert.ok(locale.meta.description.length > 40);
    assert.equal(locale.meta.detail, undefined);
  }
});

test('icon is a small valid SVG', async () => {
  const icon = await fs.readFile(path.join(ROOT, 'icon.svg'), 'utf8');
  assert.match(icon, /^<svg[\s>]/);
  assert.match(icon, /viewBox="0 0 64 64"/);
  assert.ok(Buffer.byteLength(icon) < 256 * 1024);
  assert.doesNotMatch(icon, /<script|<foreignObject|<text/i);
});

test('the panel edits exactly the Config fields', async () => {
  const source = await fs.readFile(path.join(ROOT, 'client.js'), 'utf8');
  const keys = Object.keys(Config({}));
  assert.deepEqual(keys.sort(), [
    'maxBytes', 'maxPages', 'permitPrivateTargets', 'rateLimitMs',
    'reportDir', 'respectRobots', 'timeoutMs',
  ].sort());
  for (const key of keys) {
    assert.ok(source.includes(`key: '${key}'`), `panel field missing for ${key}`);
  }
});
