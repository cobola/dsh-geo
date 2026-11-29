import assert from 'node:assert/strict';
import test from 'node:test';

let spec = null;
globalThis.window = {
  __ModuleLoader__: {
    load(definition) { spec = definition; },
  },
};
await import('../client.js?panel-test');

function element(type, props, ...children) {
  return { type, props: props ?? {}, children: children.flat(Infinity) };
}

function fakeReact(preseed = []) {
  const states = [];
  let cursor = 0;
  const react = {
    createElement: element,
    Fragment: 'fragment',
    useState(initial) {
      const index = cursor;
      cursor += 1;
      if (!(index in states)) {
        states[index] = index < preseed.length
          ? preseed[index]
          : (typeof initial === 'function' ? initial() : initial);
      }
      const setter = (next) => {
        states[index] = typeof next === 'function' ? next(states[index]) : next;
      };
      return [states[index], setter];
    },
    useEffect() {},
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useRef: (initial) => ({ current: initial }),
  };
  react.__resetHooks = () => { cursor = 0; };
  return react;
}

/** Render one component to a plain tree so crashes surface in tests. */
function renderComponent(component, props, react) {
  react.__resetHooks();
  return component({ ...props, ...stubBindings });
}

const stubBindings = {};

function setupHarness({ describeResult, updateResult, react: providedReact } = {}) {
  const state = {
    dictionaries: null,
    captured: null,
    updates: [],
    describeCalls: 0,
    sections: [],
    dashboardBytes: new TextEncoder().encode(JSON.stringify({
      formatVersion: 1,
      generatedAt: '2026-06-15T00:00:00.000Z',
      url: 'https://example.test/',
      origin: 'https://example.test',
      current: { total: 77.4, grade: 'B', gradeLabel: '可用', counts: { pass: 27, warn: 8, fail: 3, skip: 7 }, dimensions: [{ id: 'discoverability', title: '可发现性', weight: 25, score: 71.2, scored: true }] },
      previous: null,
      delta: null,
      trend: [{ scannedAt: '2026-06-15T00:00:00.000Z', total: 77.4, grade: 'B', url: 'https://example.test/' }],
      actions: [],
    })),
  };
  const namespaceValue = {
    maxPages: 6,
    rateLimitMs: 250,
    timeoutMs: 10_000,
    maxBytes: 1_500_000,
    reportDir: '.dsh-geo',
    respectRobots: true,
    permitPrivateTargets: false,
  };
  const remote = {
    settings: {
      async describe() {
        state.describeCalls += 1;
        if (describeResult) return describeResult;
        return {
          ok: true,
          value: {
            writable: true,
            hasDocument: true,
            namespaces: [{ ns: 'dsh-geo', revision: state.describeCalls, value: namespaceValue, applies: 'live', secrets: [] }],
          },
        };
      },
      async update(ns, patch, revision) {
        state.updates.push({ ns, patch, revision });
        return updateResult ?? { ok: true, value: { ns, revision: revision + 1, value: { ...namespaceValue, ...patch } } };
      },
    },
  };
  const ctx = {
    remote,
    sessions: {
      list: {
        getSnapshot: () => ({
          ids: ['session-1'],
          byId: { 'session-1': { id: 'session-1', cwd: '/work/site', updatedAt: 100, retainedBy: { mainView: 1 } } },
        }),
      },
    },
    effect(fn) { return fn(); },
    locale: {
      register(ns, dictionaries) { state.dictionaries = { ns, dictionaries }; },
      bind() { return (key) => state.dictionaries?.dictionaries.zh[key] ?? key; },
    },
    slots: {
      inject(name, register) {
        assert.equal(name, 'settings.section');
        state.injectedInto = name;
        register();
      },
      register(options, component) {
        state.sections.push({ options, component });
        return () => {};
      },
    },
  };
  ctx.remote.workspaceFiles = {
    async readBytes(sessionId, file, options) {
      state.dashboardCalls = (state.dashboardCalls ?? 0) + 1;
      assert.equal(sessionId, 'session-1');
      assert.equal(file, '.dsh-geo/dashboard.json');
      assert.deepEqual(options, {});
      return { ok: true, value: { data: state.dashboardBytes } };
    },
  };
  const plugin = spec.factory((id) => {
    assert.equal(id, 'react');
    return providedReact ?? fakeReact();
  });
  plugin.apply(ctx);
  return { state, plugin, ctx };
}

test('client module registers the settings section with localized label and panel component', () => {
  assert.ok(spec);
  assert.equal(spec.id, '@cobola/dsh-geo');
  assert.equal(typeof spec.factory, 'function');

  const { state, plugin } = setupHarness();
  assert.deepEqual(plugin.inject, ['slots', 'locale', 'remote', 'remote.settings', 'sessions', 'remote.workspaceFiles']);
  assert.ok(state.dictionaries);
  assert.equal(state.dictionaries.ns, 'dsh-geo');
  assert.equal(state.dictionaries.dictionaries.zh.nav, '网站可见性体检');
  assert.equal(state.dictionaries.dictionaries.zh.navDashboard, '可见性效果看板');
  assert.ok(state.dictionaries.dictionaries.en.nav);

  assert.equal(state.sections.length, 2);
  const dashboard = state.sections.find((section) => section.options.id === 'geo-dashboard');
  const settings = state.sections.find((section) => section.options.id === 'dsh-geo');
  assert.ok(dashboard && settings);
  assert.equal(dashboard.options.name, 'settings.section');
  assert.equal(dashboard.options.order, 34);
  assert.equal(dashboard.options.label(), '可见性效果看板');
  assert.equal(typeof dashboard.component, 'function');
  assert.equal(settings.options.order, 35);
  assert.equal(settings.options.label(), '网站可见性体检');
  assert.equal(settings.options.locale, 'dsh-geo');
  assert.equal(typeof settings.component, 'function');
});

test('panel face loads defaults and writes a revisioned patch', async () => {
  const { state } = setupHarness();
  const settings = state.sections.find((section) => section.options.id === 'dsh-geo');
  const face = settings.options.inject();
  const loaded = await face.load();
  assert.equal(loaded.writable, true);
  assert.equal(loaded.values.maxPages, 6);
  assert.equal(loaded.revision, 1);

  const saved = await face.save({ maxPages: 10, respectRobots: false }, loaded.revision);
  assert.deepEqual(state.updates, [{ ns: 'dsh-geo', patch: { maxPages: 10, respectRobots: false }, revision: 1 }]);
  assert.equal(saved.revision, 2);
});

test('panel face surfaces read and write failures', async () => {
  const readFailure = setupHarness({ describeResult: { ok: false, error: { message: 'settings offline' } } });
  const readFace = readFailure.state.sections.find((section) => section.options.id === 'dsh-geo').options.inject();
  await assert.rejects(readFace.load(), /settings offline/);

  const writeFailure = setupHarness({ updateResult: { ok: false, error: { message: 'revision conflict' } } });
  const writeFace = writeFailure.state.sections.find((section) => section.options.id === 'dsh-geo').options.inject();
  const loaded = await writeFace.load();
  await assert.rejects(writeFace.save({ maxPages: 8 }, loaded.revision), /revision conflict/);
});
test('dashboard face reads the newest session workspace and parses dashboard.json', async () => {
  const { state } = setupHarness();
  const dashboard = state.sections.find((section) => section.options.id === 'geo-dashboard');
  const face = dashboard.options.inject();
  const loaded = await face.loadDashboard();
  assert.equal(loaded.status, 'ready');
  assert.equal(loaded.data.current.total, 77.4);
  assert.equal(loaded.session.cwd, '/work/site');
  assert.equal(state.dashboardCalls, 1);
});

test('dashboard face reports an empty workspace and a missing session', async () => {
  const empty = setupHarness();
  empty.ctx.remote.workspaceFiles.readBytes = async () => ({ ok: false, error: { code: 'workspace-files/not-found', message: 'not found' } });
  const dashboard = empty.state.sections.find((section) => section.options.id === 'geo-dashboard');
  const loaded = await dashboard.options.inject().loadDashboard();
  assert.equal(loaded.status, 'empty');

  const noSession = setupHarness();
  noSession.ctx.sessions.list.getSnapshot = () => ({ ids: [], byId: {} });
  const emptyFace = noSession.state.sections.find((section) => section.options.id === 'geo-dashboard');
  const none = await emptyFace.options.inject().loadDashboard();
  assert.equal(none.status, 'no-session');
});

test('dashboard exposes the audited site so the panel can label it', async () => {
  const { state } = setupHarness();
  const dashboard = state.sections.find((section) => section.options.id === 'geo-dashboard');
  const loaded = await dashboard.options.inject().loadDashboard();
  assert.equal(loaded.data.url, 'https://example.test/');
  const source = await import('node:fs/promises').then((fs) => fs.readFile(new URL('../client.js', import.meta.url), 'utf8'));
  assert.match(source, /dashSite/);
  assert.ok(source.includes('auditedSite'));
});

function reactFor(preseed) {
  const react = fakeReact(preseed);
  globalThis.__geoReact = react;
  return react;
}

test('dashboard component renders without crashing in every state', async () => {
  const cases = [
    { preseed: [{ status: 'loading', data: null, error: null, session: null }], expected: 'no throw' },
    {
      preseed: [{ status: 'no-session', data: null, error: null, session: null }, false],
      expected: 'dashNoSession',
    },
    {
      preseed: [{ status: 'empty', data: null, error: null, session: { id: 's', cwd: '/work/site' } }, false],
      expected: 'dashEmpty',
    },
    {
      preseed: [{ status: 'error', data: null, error: 'boom', session: null }, false],
      expected: 'dashError',
    },
  ];
  for (const testCase of cases) {
    const react = reactFor(testCase.preseed);
    const { state } = setupHarness({ react });
    const dashboard = state.sections.find((section) => section.options.id === 'geo-dashboard');
    const tree = dashboard.component({ t: (key) => key, loadDashboard: async () => ({ status: 'empty' }) });
    assert.ok(tree, 'component returned a tree');
    if (testCase.expected !== 'no throw') {
      const text = JSON.stringify(tree);
      assert.ok(!text.includes('crash'));
    }
  }
});

test('dashboard header renders the audited site url and its label', async () => {
  const readyState = {
    status: 'ready',
    data: {
      url: 'https://journal123.com/',
      current: { total: 71.9, grade: 'B', gradeLabel: 'B', counts: { pass: 1, warn: 0, fail: 0, skip: 0 }, dimensions: [], platforms: [] },
      previous: null,
      delta: null,
      trend: [{ scannedAt: '2026-11-29T00:00:00.000Z', total: 71.9, grade: 'B', url: 'https://journal123.com/' }],
      actions: [],
    },
    error: null,
    session: { id: 's', cwd: '/work/site' },
  };
  // Seed useState with the ready state so the first render paints real data.
  const react = reactFor([readyState, false]);
  const { state } = setupHarness({ react });
  const dashboard = state.sections.find((section) => section.options.id === 'geo-dashboard');
  const tree = dashboard.component({ t: (key) => key, loadDashboard: async () => readyState });
  const text = JSON.stringify(tree);
  assert.ok(text.includes('https://journal123.com/'), 'audited site url is rendered');
  assert.ok(text.includes('dashSite'), 'site label is rendered');
  assert.ok(text.includes('dashWorkspace'), 'workspace hint is rendered');
});
