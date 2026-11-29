import assert from 'node:assert/strict';
import test from 'node:test';

import { listProfiles, profileById, PLATFORM_PROFILES } from '../lib/profiles.js';

test('profiles expose evidence-backed boundaries without changing Core scoring', () => {
  assert.equal(profileById('core').maturity, 'implemented');
  assert.equal(profileById('google').maturity, 'implemented');
  assert.equal(profileById('bing').maturity, 'source-mapped');
  assert.equal(profileById('baidu').maturity, 'source-mapped');
  assert.ok(profileById('google').sources.some((url) => url.includes('developers.google.com')));
  assert.ok(profileById('bing').sources.some((url) => url.includes('bing.com')));
  assert.ok(profileById('baidu').limitation.includes('公开'));
  assert.equal(profileById('unknown'), null);
  const profiles = listProfiles();
  assert.deepEqual(profiles.map((profile) => profile.id), Object.keys(PLATFORM_PROFILES));
  assert.ok(profiles.every((profile) => Array.isArray(profile.sources)));
});
