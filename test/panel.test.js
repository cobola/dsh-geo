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
    toolviews: [],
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
        state.injectedInto = name;
        state.slotNames = [...(state.slotNames ?? []), name];
        register();
      },
      register(options, component) {
        if (options.name === 'settings.section') state.sections.push({ options, component });
        if (options.name === 'tool.call.toolview') state.toolviews.push({ options, component });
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

function reactFor(preseed = []) {
  const react = fakeReact(preseed);
  globalThis.__geoReact = react;
  return react;
}

test('client registers one settings section and one tool card per geo tool', () => {
  assert.ok(spec);
  assert.equal(spec.id, '@cobola/dsh-geo');
  assert.equal(typeof spec.factory, 'function');

  const { state, plugin } = setupHarness();
  assert.ok(plugin.inject.includes('slots'));
  assert.ok(plugin.inject.includes('locale'));
  assert.ok(plugin.inject.includes('remote.settings'));
  assert.ok(state.dictionaries);
  assert.equal(state.dictionaries.ns, 'dsh-geo');
  assert.equal(state.dictionaries.dictionaries.zh.nav, 'dsh-geo');
  assert.ok(state.dictionaries.dictionaries.en.nav);

  // Settings holds configuration only.
  assert.equal(state.sections.length, 1);
  const settings = state.sections[0];
  assert.equal(settings.options.name, 'settings.section');
  assert.equal(settings.options.id, 'dsh-geo');
  assert.equal(settings.options.order, 35);
  assert.equal(settings.options.locale, 'dsh-geo');
  assert.equal(settings.options.label(), 'dsh-geo');
  assert.equal(typeof settings.component, 'function');

  // Results live in the transcript, keyed by wire tool name.
  assert.deepEqual(state.toolviews.map((entry) => entry.options.key), ['geo_scan', 'geo_fix_plan']);
  assert.ok(state.toolviews.every((entry) => entry.options.name === 'tool.call.toolview'));
  assert.ok(state.toolviews.every((entry) => typeof entry.component === 'function'));
  assert.ok(!(state.slotNames ?? []).includes('settings.section') === false);

  // The dashboard page is gone from Settings.
  assert.ok(!state.sections.some((entry) => entry.options.id === 'geo-dashboard'));
});

test('settings face loads defaults and writes a revisioned patch', async () => {
  const { state } = setupHarness();
  const face = state.sections[0].options.inject();
  const loaded = await face.load();
  assert.equal(loaded.writable, true);
  assert.equal(loaded.values.maxPages, 6);
  assert.equal(loaded.revision, 1);

  const saved = await face.save({ maxPages: 10, respectRobots: false }, loaded.revision);
  assert.deepEqual(state.updates, [{ ns: 'dsh-geo', patch: { maxPages: 10, respectRobots: false }, revision: 1 }]);
  assert.equal(saved.revision, 2);
});

test('settings face surfaces read and write failures', async () => {
  const readFailure = setupHarness({ describeResult: { ok: false, error: { message: 'settings offline' } } });
  await assert.rejects(readFailure.state.sections[0].options.inject().load(), /settings offline/);

  const writeFailure = setupHarness({ updateResult: { ok: false, error: { message: 'revision conflict' } } });
  const writeFace = writeFailure.state.sections[0].options.inject();
  const loaded = await writeFace.load();
  await assert.rejects(writeFace.save({ maxPages: 8 }, loaded.revision), /revision conflict/);
});

test('geo tool card renders loading, error and result phases without crashing', () => {
  const react = reactFor([]);
  const { state } = setupHarness({ react });
  const scanCard = state.toolviews.find((entry) => entry.options.key === 'geo_scan');
  assert.ok(scanCard);

  const preparing = scanCard.component({
    t: (key) => key,
    toolName: 'geo_scan',
    phase: 'preparing',
    block: { args: '{"url":"https://journal123.com"}' },
  });
  assert.ok(preparing);

  const failed = scanCard.component({
    t: (key) => key,
    toolName: 'geo_scan',
    phase: 'result',
    block: { isError: true, error: { reason: 'robots refused' } },
  });
  assert.equal(failed.props.role, 'alert');

  const result = scanCard.component({
    t: (key) => key,
    toolName: 'geo_scan',
    phase: 'result',
    block: {
      isError: false,
      meta: {
        kind: 'geo-scan',
        url: 'https://journal123.com/',
        total: 71.9,
        grade: 'B',
        pages: 6,
        dimensions: [{ title: '可发现性', score: 94.2, weight: 25 }],
        platforms: [{ title: 'Bing / Copilot', total: 100 }],
        actions: [{ ruleId: 'cite.freshness', dimensionTitle: '可引用性', title: '内容时效可判定', evidence: '未声明日期', fix: '加 dateModified' }],
        comparison: { before: 69.9, after: 71.9, totalDelta: 2 },
        paths: { report: '.dsh-geo/report.md' },
      },
    },
  });
  const text = JSON.stringify(result);
  assert.ok(text.includes('71.9'), 'score is rendered');
  assert.ok(text.includes('journal123.com'), 'audited url is rendered');
  assert.ok(text.includes('可发现性'), 'dimension row is rendered');
  assert.ok(text.includes('Bing / Copilot'), 'platform row is rendered');
  assert.ok(text.includes('内容时效可判定'), 'top fix is rendered');
  assert.ok(text.includes('.dsh-geo/report.md'), 'report path is rendered');

  const planCard = state.toolviews.find((entry) => entry.options.key === 'geo_fix_plan');
  const plan = planCard.component({
    t: (key) => key,
    toolName: 'geo_fix_plan',
    phase: 'result',
    block: {
      isError: false,
      meta: { kind: 'geo-fix-plan', url: 'https://journal123.com/', actionCount: 17, actions: [], paths: {} },
    },
  });
  assert.ok(JSON.stringify(plan).includes('17'));
});

test('a tool card without a presentation payload renders nothing', () => {
  const react = reactFor([]);
  const { state } = setupHarness({ react });
  const scanCard = state.toolviews.find((entry) => entry.options.key === 'geo_scan');
  const rendered = scanCard.component({
    t: (key) => key,
    toolName: 'geo_scan',
    phase: 'result',
    block: { isError: false },
  });
  assert.equal(rendered, null);
});
