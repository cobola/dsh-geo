/**
 * Entity-graph helpers: name normalisation, `sameAs` classification and the
 * scope of an entity claim. Pure functions, so they are tested without a server.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  classifySameAs, danglingIdReferences, declaredEntities, entityKind, idReferences, idsByEntityName, kindsById,
  nameVisibleOnPage, normalizeName,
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

test('idReferences walks arrays, string refs and nodes of any type', () => {
  const pages = [{
    facts: {
      origin: 'https://acme.test',
      jsonLdEntities: [
        {
          '@type': 'Article',
          '@id': 'https://acme.test/post#article',
          author: [{ '@id': 'https://acme.test/#person' }],
          publisher: 'https://acme.test/#organization',
        },
        { '@type': 'WebSite', '@id': 'https://acme.test/#website', name: 'Acme' },
        { '@type': 'Person', '@id': 'https://acme.test/#person', name: 'Li' },
        { '@type': 'Organization', '@id': 'https://acme.test/#organization', name: 'Acme' },
      ],
    },
  }];
  const refs = idReferences(pages);
  assert.deepEqual(refs.map((ref) => ref.id).sort(), ['https://acme.test/#organization', 'https://acme.test/#person']);
  // A ref to a declared WebSite node is not dangling, even though WebSite is
  // not an Organization/Person claim.
  assert.deepEqual(danglingIdReferences(pages), []);
});

test('same-origin dangling refs are reported, external ones are not the site\'s business', () => {
  const pages = [{
    facts: {
      origin: 'https://acme.test',
      jsonLdEntities: [
        {
          '@type': 'Article',
          '@id': 'https://acme.test/post#article',
          publisher: { '@id': 'https://acme.test/#nobody' },
          about: { '@id': 'https://www.wikidata.org/entity/Q1' },
        },
      ],
    },
  }];
  const dangling = danglingIdReferences(pages);
  assert.equal(dangling.length, 1);
  assert.equal(dangling[0].id, 'https://acme.test/#nobody');
});

test('a reference to a node declared on another crawled page resolves', () => {
  const pages = [
    { facts: { origin: 'https://acme.test', jsonLdEntities: [{ '@type': 'Organization', '@id': 'https://acme.test/#org', name: 'Acme' }] } },
    { facts: { origin: 'https://acme.test', jsonLdEntities: [{ '@type': 'Article', '@id': 'https://acme.test/p#a', publisher: { '@id': 'https://acme.test/#org' } }] } },
  ];
  assert.deepEqual(danglingIdReferences(pages), []);
});

test('a bare reference node does not count as a declaration', () => {
  // Extraction descends into publisher/founder, so a `{"@id": …}` stub appears
  // among the entities; it must not make the target look declared.
  const pages = [{
    facts: {
      origin: 'https://acme.test',
      jsonLdEntities: [
        { '@type': 'Organization', '@id': 'https://acme.test/#org', name: 'Acme', founder: { '@id': 'https://acme.test/#founder' } },
        { '@id': 'https://acme.test/#founder' },
      ],
    },
  }];
  const dangling = danglingIdReferences(pages);
  assert.equal(dangling.length, 1);
  assert.equal(dangling[0].id, 'https://acme.test/#founder');
});

test('a node declared with @type and @id only is still a declaration', () => {
  // Extraction descends into publisher/founder, so both a real declaration and a
  // bare reference stub show up among the entities. Only the stub must be
  // ignored: a node carrying @type is a claim, not a pointer.
  const pages = [{
    facts: {
      origin: 'https://acme.test',
      jsonLdEntities: [
        { '@type': 'Article', '@id': 'https://acme.test/p#a', publisher: { '@id': 'https://acme.test/#org' } },
        { '@type': 'Organization', '@id': 'https://acme.test/#org' },
      ],
    },
  }];
  assert.deepEqual(danglingIdReferences(pages), []);

  const refOnly = [{
    facts: {
      origin: 'https://acme.test',
      jsonLdEntities: [
        { '@type': 'Article', '@id': 'https://acme.test/p#a', publisher: { '@id': 'https://acme.test/#org' } },
        { '@id': 'https://acme.test/#org' },
      ],
    },
  }];
  assert.equal(danglingIdReferences(refOnly).length, 1);
});
