/**
 * Entity-graph helpers: name normalisation, `sameAs` classification and the
 * scope of an entity claim. Pure functions, so they are tested without a server.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  classifySameAs, declaredEntities, entityKind, idsByEntityName, kindsById, nameVisibleOnPage, normalizeName,
} from '../lib/entity.js';

test('entityKind recognises organisation and person claims only', () => {
  assert.equal(entityKind({ '@type': 'Organization' }), 'organization');
  assert.equal(entityKind({ '@type': ['LocalBusiness', 'Organization'] }), 'organization');
  assert.equal(entityKind({ '@type': 'Person' }), 'person');
  assert.equal(entityKind({ '@type': 'WebSite' }), null);
  assert.equal(entityKind({ '@type': 'BlogPosting' }), null);
  assert.equal(entityKind({ '@type': 'ContactPoint' }), null);
  assert.equal(entityKind({}), null);
});

test('normalizeName compares spellings, not typography', () => {
  assert.equal(normalizeName('Northwind GEO Lab'), normalizeName('northwind  geo-lab'));
  assert.equal(normalizeName('Acme, Inc.'), normalizeName('ACME Inc'));
  assert.equal(normalizeName('诺斯温德实验室'), normalizeName('诺斯温德实验室'));
  assert.notEqual(normalizeName('Acme Inc'), normalizeName('Acme Labs'));
});

test('classifySameAs separates an entity profile from its works', () => {
  const profiles = [
    'https://github.com/northwind-geo-lab',
    'https://www.linkedin.com/company/northwind-geo-lab/',
    'https://x.com/northwindgeo',
    'https://wikidata.org/wiki/Q12345678',
    'https://orcid.org/0000-0002-1825-0097',
  ];
  for (const url of profiles) {
    assert.equal(classifySameAs(url).kind, 'profile', url);
  }

  const works = [
    'https://github.com/northwind-geo-lab/geo-analysis',
    'https://doi.org/10.5281/zenodo.123456',
    'https://pypi.org/project/geo-audit/',
    'https://www.npmjs.com/package/geo-audit',
    'https://x.com/northwindgeo/status/1234567890',
    'https://www.youtube.com/watch?v=abc123',
  ];
  for (const url of works) {
    assert.equal(classifySameAs(url).kind, 'work', url);
  }

  // Unrecognised hosts are not guessed at: a two-segment path could be a real
  // profile page, and a rule that guesses is a rule that reports noise.
  assert.equal(classifySameAs('https://example.com/some/profile').kind, 'unknown');
  assert.equal(classifySameAs('https://northwind.example/').kind, 'unknown');
});

test('declaredEntities collects entity claims across pages', () => {
  const page = {
    facts: {
      url: 'https://acme.test/',
      jsonLdEntities: [
        { '@type': 'Organization', '@id': 'https://acme.test/#organization', name: 'Acme' },
        { '@type': 'Person', name: 'Li Wei' },
        { '@type': 'WebSite', name: 'Acme site' },
      ],
    },
  };
  const entities = declaredEntities([page]);
  assert.equal(entities.length, 2);
  assert.deepEqual(entities.map((entry) => entry.kind), ['organization', 'person']);
  assert.deepEqual(entities.map((entry) => entry.id), ['https://acme.test/#organization', null]);
});

test('one entity with two ids, and one id with two kinds, are both visible', () => {
  const entities = [
    { kind: 'organization', id: 'https://acme.test/#organization', name: 'Acme' },
    { kind: 'organization', id: 'https://acme.test/#company', name: 'Acme' },
    { kind: 'person', id: 'https://acme.test/#organization', name: 'Li Wei' },
  ];
  const byName = idsByEntityName(entities);
  assert.equal(byName.get('acme').ids.size, 2);

  const byId = kindsById(entities);
  assert.deepEqual([...byId.get('https://acme.test/#organization')].sort(), ['organization', 'person']);
});

test('nameVisibleOnPage checks title, H1 and body text', () => {
  const page = {
    facts: {
      title: 'Acme Analytics — 数据平台',
      headings: [{ level: 1, text: '数据平台' }],
      contentText: 'Acme Analytics 帮助团队分析数据。',
      text: '',
    },
  };
  assert.equal(nameVisibleOnPage('Acme Analytics', page), true);
  assert.equal(nameVisibleOnPage('Acme Analytics GmbH', page), false);
});
