/**
 * Browser half of dsh-geo: a Settings section that edits the plugin's live
 * defaults (crawl budget, robots policy, rate/size limits, report directory).
 *
 * Hand-written lazy factory in the client module format. It uses only React
 * from the page module table, the host theme tokens, and the generic
 * `ctx.remote.settings` form service — no Harness client package imports.
 */

window.__ModuleLoader__.load({
  id: '@cobola/dsh-geo',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'dsh-geo';
    const TOOLS = 'geo_scan / geo_fix_plan';

    const DICT = {
      zh: {
        nav: 'dsh-geo',
        title: 'dsh-geo scan settings',
        lede: 'These settings configure scan behaviour and report location only — they are not tied to any site. Site data comes from each geo_scan run. Changes take effect immediately and never change the rubric.',
        tools: 'Tools',
        toolsHint: 'Ask the agent to audit a site and generate a fix plan, then audit again after the code changes to compare scores. Reports go to the configured report directory in the workspace (default .dsh-geo/).',
        crawl: 'Crawl',
        maxPages: 'Page budget',
        maxPagesHint: '1–50, default 6. More pages take longer; this does not improve a score by itself.',
        respectRobots: 'Respect robots.txt',
        respectRobotsHint: 'On by default. Turn it off only for sites you own where you have confirmed the audit may bypass robots.',
        rateLimitMs: 'Per-host request interval (ms)',
        rateLimitMsHint: 'Default 250. A robots.txt Crawl-delay can only widen the interval (capped at 5s).',
        timeoutMs: 'Per-request timeout (ms)',
        timeoutMsHint: 'Default 10000. This bounds one request (including a slow body), not the whole scan.',
        maxBytes: 'Response size cap (bytes)',
        maxBytesHint: 'Default 1500000 (~1.5 MB). Larger bodies are truncated and marked truncated.',
        reportDir: 'Report directory',
        reportDirHint: 'Relative to the workspace and confined to .dsh-geo/. Default .dsh-geo.',
        targets: 'Target scope',
        permitPrivate: 'Allow loopback / private targets',
        permitPrivateHint: 'Off by default. Even when on, a tool call must still pass allow_private explicitly before loopback or private addresses are scanned.',
        permitPrivateWarning: 'Enable only for development/staging sites you own; cloud metadata addresses are always refused.',
        save: 'Save',
        saving: 'Saving…',
        loading: 'Loading…',
        saved: 'Saved. The next tool call will use the new settings.',
        invalidNumber: 'Enter a valid number within the range shown.',
        invalidDir: 'The report directory must be .dsh-geo or a subdirectory under .dsh-geo/.',
        noChanges: 'Nothing to save.',
        conflictReloaded: 'Settings changed elsewhere. The latest values were reloaded; review them and save again.',
        reload: 'Reload',
        readOnly: 'This profile refuses writes; settings can only be changed through cordis.patch.yml.',
        loadError: 'Could not read settings',
        saveError: 'Could not save',
        unavailable: 'The settings service is unavailable; the panel cannot edit values.',
        badge: 'Reproducible rubric scoring · no ranking prediction',
        cardScanning: 'Scanning the site…',
        cardPlanning: 'Building the fix plan…',
        cardFailed: 'The audit did not complete',
        cardDelta: 'vs previous',
        cardPlatforms: 'Platform reference score (not in total)',
        cardPillars: 'Pillars (SEO / AEO / GEO)',
        cardActions: 'Fix first',
      },
      en: {
        nav: 'dsh-geo',
        title: 'dsh-geo scan settings',
        lede: 'These settings configure scan behaviour and report location only — they are not tied to any site. Site data comes from each geo_scan run, and these values never change the rubric.',
        tools: 'Tools',
        toolsHint: 'Ask the agent to audit a site, generate a fix plan, then audit again after the code changes. Reports live in the configured report directory (default .dsh-geo/).',
        crawl: 'Crawl',
        maxPages: 'Page budget',
        maxPagesHint: '1–50, default 6. More pages take longer; this does not improve a score by itself.',
        respectRobots: 'Respect robots.txt',
        respectRobotsHint: 'On by default. Turn it off only for sites you own where you have confirmed the audit may bypass robots.',
        rateLimitMs: 'Per-host request interval (ms)',
        rateLimitMsHint: 'Default 250. A robots.txt Crawl-delay can only widen the interval (capped at 5s).',
        timeoutMs: 'Per-request timeout (ms)',
        timeoutMsHint: 'Default 10000. This bounds one request (including a slow body), not the whole scan.',
        maxBytes: 'Response size cap (bytes)',
        maxBytesHint: 'Default 1500000 (~1.5 MB). Larger bodies are truncated and marked truncated.',
        reportDir: 'Report directory',
        reportDirHint: 'Relative to the workspace and confined to .dsh-geo/. Default .dsh-geo.',
        targets: 'Target scope',
        permitPrivate: 'Allow loopback / private targets',
        permitPrivateHint: 'Off by default. Even when on, a tool call must pass allow_private explicitly.',
        permitPrivateWarning: 'Enable only for development/staging sites you own; cloud metadata stays blocked.',
        save: 'Save',
        saving: 'Saving…',
        loading: 'Loading…',
        saved: 'Saved. The next tool call uses the new values.',
        invalidNumber: 'Enter a valid number within the range shown.',
        invalidDir: 'The report directory must be .dsh-geo or a subdirectory under it.',
        noChanges: 'Nothing to save.',
        conflictReloaded: 'Settings changed elsewhere. The latest values were reloaded; review and save again.',
        reload: 'Reload',
        readOnly: 'This profile refuses writes; edit cordis.patch.yml instead.',
        loadError: 'Could not read settings',
        saveError: 'Could not save',
        unavailable: 'The settings service is unavailable; the panel cannot edit values.',
        badge: 'Reproducible checks · no ranking prediction',
        cardScanning: 'Scanning the site…',
        cardPlanning: 'Building the fix plan…',
        cardFailed: 'The audit did not complete',
        cardDelta: 'vs previous',
        cardPlatforms: 'Platform scores (not in Core total)',
        cardPillars: 'Pillars (SEO / AEO / GEO)',
        cardActions: 'Top fixes',
      },
    };

    const DEFAULT_VALUES = {
      maxPages: 6,
      rateLimitMs: 250,
      timeoutMs: 10000,
      maxBytes: 1500000,
      reportDir: '.dsh-geo',
      respectRobots: true,
      permitPrivateTargets: false,
    };

    const FIELDS = [
      { key: 'maxPages', kind: 'number', min: 1, max: 50, label: 'maxPages', hint: 'maxPagesHint' },
      { key: 'rateLimitMs', kind: 'number', min: 0, max: 60000, label: 'rateLimitMs', hint: 'rateLimitMsHint' },
      { key: 'timeoutMs', kind: 'number', min: 500, max: 120000, label: 'timeoutMs', hint: 'timeoutMsHint' },
      { key: 'maxBytes', kind: 'number', min: 65536, max: 20000000, label: 'maxBytes', hint: 'maxBytesHint' },
      { key: 'reportDir', kind: 'text', label: 'reportDir', hint: 'reportDirHint' },
      { key: 'respectRobots', kind: 'checkbox', label: 'respectRobots', hint: 'respectRobotsHint' },
      { key: 'permitPrivateTargets', kind: 'checkbox', label: 'permitPrivate', hint: 'permitPrivateHint' },
    ];

    const styles = {
      page: { padding: '20px 24px 40px', maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 16 },
      title: { margin: 0, fontSize: 18, fontWeight: 600, color: 'var(--dsw-alias-label-primary, #1f2328)' },
      lede: { margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary, #59636e)' },
      badge: {
        alignSelf: 'flex-start', padding: '3px 8px', borderRadius: 999, fontSize: 11,
        color: 'var(--dsw-alias-brand-primary, #0969da)',
        background: 'var(--dsw-alias-bg-layer-2, #f6f8fa)',
        border: '1px solid var(--dsw-alias-border-l2, #d0d7de)',
      },
      card: {
        border: '1px solid var(--dsw-alias-border-l2, #d0d7de)',
        borderRadius: 10,
        background: 'var(--dsw-alias-bg-layer-1, #ffffff)',
        padding: '14px 16px',
      },
      sectionLabel: {
        fontSize: 12, fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase',
        color: 'var(--dsw-alias-label-tertiary, #6e7781)', marginBottom: 10,
      },
      row: { display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 0', borderTop: '1px solid var(--dsw-alias-border-l1, #eaeef2)' },
      rowFirst: { display: 'flex', flexDirection: 'column', gap: 4, padding: '0 0 10px' },
      labelLine: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
      label: { fontSize: 13, fontWeight: 500, color: 'var(--dsw-alias-label-primary, #1f2328)' },
      hint: { fontSize: 12, lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary, #59636e)' },
      input: {
        width: 180, padding: '5px 8px', fontSize: 13, borderRadius: 6,
        border: '1px solid var(--dsw-alias-border-l2, #d0d7de)',
        background: 'var(--dsw-alias-bg-base, #ffffff)',
        color: 'var(--dsw-alias-label-primary, #1f2328)',
      },
      switch: { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 },
      actions: { display: 'flex', alignItems: 'center', gap: 10 },
      save: {
        padding: '6px 14px', fontSize: 13, fontWeight: 500, borderRadius: 6, cursor: 'pointer',
        border: '1px solid var(--dsw-alias-brand-primary, #0969da)',
        background: 'var(--dsw-alias-brand-primary, #0969da)', color: '#ffffff',
      },
      saveDisabled: { opacity: 0.55, cursor: 'default' },
      ghost: {
        padding: '6px 12px', fontSize: 13, borderRadius: 6, cursor: 'pointer',
        border: '1px solid var(--dsw-alias-border-l2, #d0d7de)',
        background: 'transparent', color: 'var(--dsw-alias-label-primary, #1f2328)',
      },
      ok: { fontSize: 12, color: 'var(--dsw-alias-state-success-primary, #1a7f37)' },
      error: { fontSize: 12, color: 'var(--dsw-alias-state-error-primary, #cf222e)' },
      mono: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12 },
      cardGrid: { display: 'flex', flexWrap: 'wrap', gap: 12 },
      cardBox: {
        flex: '1 1 180px', minWidth: 160, padding: '14px 16px', borderRadius: 10,
        border: '1px solid var(--dsw-alias-border-l2, #d0d7de)',
        background: 'var(--dsw-alias-bg-layer-1, #ffffff)',
      },
      cardValue: { fontSize: 30, fontWeight: 700, lineHeight: 1.1, color: 'var(--dsw-alias-label-primary, #1f2328)' },
      cardCap: { fontSize: 12, color: 'var(--dsw-alias-label-tertiary, #6e7781)', marginBottom: 6 },
      cardDelta: { fontSize: 12, marginTop: 4 },
      barTrack: {
        height: 6, borderRadius: 999, overflow: 'hidden',
        background: 'var(--dsw-alias-bg-layer-3, #eaeef2)', width: '100%',
      },
      barFill: { height: '100%', borderRadius: 999, background: 'var(--dsw-alias-brand-primary, #0969da)' },
      cardRow: { display: 'grid', gridTemplateColumns: '132px minmax(0, 1fr) 44px', gap: 10, alignItems: 'center', padding: '4px 0' },
      cardList: { display: 'flex', flexDirection: 'column', gap: 6 },
      cardItem: { fontSize: 12, lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary, #59636e)' },
      cardStrong: { fontWeight: 600, color: 'var(--dsw-alias-label-primary, #1f2328)' },
      effortTag: {
        fontSize: 11, padding: '1px 6px', marginLeft: 4, borderRadius: 4,
        color: 'var(--dsw-alias-label-tertiary, #6e7781)',
        background: 'var(--dsw-alias-bg-layer-2, #f6f8fa)',
        whiteSpace: 'nowrap',
      },
    };

    function Field(props) {
      const { t, field, value, disabled, onChange } = props;
      const label = t(field.label);
      const hint = t(field.hint);
      if (field.kind === 'checkbox') {
        return h('div', { style: props.first ? styles.rowFirst : styles.row },
          h('label', { style: styles.labelLine },
            h('span', { style: styles.label }, label),
            h('input', {
              type: 'checkbox',
              checked: Boolean(value),
              disabled,
              'aria-label': label,
              onChange: (event) => onChange(event.target.checked),
            })),
          h('span', { style: styles.hint }, hint));
      }
      return h('div', { style: props.first ? styles.rowFirst : styles.row },
        h('label', { style: styles.labelLine },
          h('span', { style: styles.label }, label),
          h('input', {
            type: field.kind === 'number' ? 'number' : 'text',
            style: styles.input,
            value: value === undefined || value === null ? '' : String(value),
            min: field.min,
            max: field.max,
            step: field.kind === 'number' ? 1 : undefined,
            disabled,
            'aria-label': label,
            onChange: (event) => onChange(field.kind === 'number'
              ? (event.target.value === '' ? '' : Number(event.target.value))
              : event.target.value),
          })),
        h('span', { style: styles.hint }, hint));
    }

    function GeoPanel(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key;
      const [state, setState] = React.useState({ status: 'loading', error: null, revision: 0, values: {}, writable: false });
      const [saving, setSaving] = React.useState(false);
      const [message, setMessage] = React.useState(null);

      const load = React.useCallback(async () => {
        setMessage(null);
        setState((previous) => ({ ...previous, status: previous.status === 'ready' ? 'ready' : 'loading', error: null }));
        try {
          const values = await props.load();
          setState({
            status: 'ready',
            error: null,
            revision: values.revision,
            values: { ...DEFAULT_VALUES, ...values.values },
            writable: values.writable,
          });
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          setState((previous) => previous.status === 'ready'
            ? { ...previous, error: message }
            : { status: 'error', error: message, revision: 0, values: {}, writable: false });
        }
      }, [props]);

      // Load once; the face is re-read by the explicit reload button.
      React.useEffect(() => { void load(); }, []);

      const setField = (key, value) => {
        setMessage(null);
        setState((previous) => ({ ...previous, values: { ...previous.values, [key]: value } }));
      };

      const onSave = async () => {
        for (const field of FIELDS) {
          if (field.kind !== 'number') continue;
          const value = Number(state.values[field.key]);
          if (!Number.isFinite(value) || value < field.min || value > field.max) {
            setMessage({ kind: 'error', text: `${t(field.label)}: ${t('invalidNumber')}` });
            return;
          }
        }
        const reportDir = String(state.values.reportDir ?? '').trim();
        if (reportDir !== '.dsh-geo' && !reportDir.startsWith('.dsh-geo/')) {
          setMessage({ kind: 'error', text: t('invalidDir') });
          return;
        }
        setSaving(true);
        setMessage(null);
        try {
          const saved = await props.save(state.values, state.revision);
          setState({ status: 'ready', error: null, revision: saved.revision, values: saved.values, writable: saved.writable });
          setMessage({ kind: 'ok', text: t('saved') });
        } catch (error) {
          const text = error && error.message ? error.message : String(error);
          if (/conflict|revision/i.test(text)) {
            await load();
            setMessage({ kind: 'error', text: t('conflictReloaded') });
          } else {
            setMessage({ kind: 'error', text: `${t('saveError')}: ${text}` });
          }
        } finally {
          setSaving(false);
        }
      };

      const children = [];

      children.push(h('div', { key: 'head', style: { display: 'flex', flexDirection: 'column', gap: 8 } },
        h('h2', { style: styles.title }, t('title')),
        h('p', { style: styles.lede }, t('lede')),
        h('span', { style: styles.badge }, t('badge'))));

      children.push(h('div', { key: 'tools', style: styles.card },
        h('div', { style: styles.sectionLabel }, t('tools')),
        h('div', { style: { ...styles.label, ...styles.mono } }, TOOLS),
        h('p', { style: { ...styles.hint, margin: '6px 0 0' } }, t('toolsHint'))));

      if (state.status === 'loading') {
        children.push(h('div', { key: 'loading', style: { ...styles.hint, padding: 8 } }, t('loading')));
      } else if (state.status === 'error') {
        children.push(h('div', {
          key: 'load-error',
          role: 'alert',
          style: { ...styles.card, ...styles.error },
        }, `${t('loadError')}: ${state.error}`));
      } else {
        if (state.error) {
          children.push(h('div', {
            key: 'stale-error',
            role: 'alert',
            style: { ...styles.card, ...styles.error },
          }, `${t('loadError')}: ${state.error}`));
        }
        const rows = [];
        rows.push(h('div', { key: 'section-label', style: styles.sectionLabel }, t('crawl')));
        FIELDS.forEach((field, index) => {
          if (field.key === 'permitPrivateTargets') return;
          rows.push(h(Field, {
            key: field.key,
            t,
            field,
            first: index === 0,
            value: state.values[field.key],
            disabled: !state.writable || saving,
            onChange: (value) => setField(field.key, value),
          }));
        });
        rows.push(h('div', { key: 'target-label', style: { ...styles.sectionLabel, marginTop: 16 } }, t('targets')));
        rows.push(h(Field, {
          key: 'permitPrivateTargets',
          t,
          field: FIELDS.find((field) => field.key === 'permitPrivateTargets'),
          first: true,
          value: state.values.permitPrivateTargets,
          disabled: !state.writable || saving,
          onChange: (value) => setField('permitPrivateTargets', value),
        }));
        if (state.values.permitPrivateTargets) {
          rows.push(h('div', {
            key: 'private-warning',
            style: { ...styles.hint, color: 'var(--dsw-alias-state-warn-primary, #9a6700)' },
          }, t('permitPrivateWarning')));
        }
        children.push(h('div', { key: 'form', style: styles.card }, rows));
      }

      if (state.status === 'ready' && !state.writable) {
        children.push(h('div', { key: 'readonly', style: { ...styles.hint, color: 'var(--dsw-alias-state-warn-primary, #9a6700)' } }, t('readOnly')));
      }
      if (message) {
        children.push(h('div', {
          key: 'message',
          role: message.kind === 'ok' ? 'status' : 'alert',
          'aria-live': message.kind === 'ok' ? 'polite' : 'assertive',
          style: message.kind === 'ok' ? styles.ok : styles.error,
        }, message.text));
      }
      children.push(h('div', { key: 'actions', style: styles.actions },
        h('button', {
          type: 'button',
          style: { ...styles.save, ...(saving || state.status !== 'ready' || !state.writable ? styles.saveDisabled : {}) },
          disabled: saving || state.status !== 'ready' || !state.writable,
          onClick: () => { void onSave(); },
        }, saving ? t('saving') : t('save')),
        h('button', {
          type: 'button',
          style: styles.ghost,
          disabled: saving,
          onClick: () => { void load(); },
        }, t('reload'))));

      return h('div', { style: styles.page }, children);
    }

    /**
     * The tool call's own card in the transcript: score, dimensions, platform
     * profile and the top fixes, plus the delta when a previous scan exists.
     * Rendering stops at the payload the Host already computed.
     * @param props - tool view props: phase, block, and the presentation meta.
     */
    function GeoToolCard(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key;
      const phase = props.phase;
      const block = props.block;

      if (phase === 'preparing' || phase === 'start') {
        return h('div', { style: styles.card },
          h('div', { style: styles.sectionLabel }, props.toolName === 'geo_scan' ? t('cardScanning') : t('cardPlanning')),
          h('div', { style: styles.hint }, block && block.args ? summarizeArgs(block.args) : ''));
      }
      if (!block || block.isError) {
        const reason = block && block.error && block.error.reason ? block.error.reason : t('cardFailed');
        return h('div', { ...{ style: { ...styles.card, ...styles.error } }, role: 'alert' },
          h('div', { style: styles.sectionLabel }, t('cardFailed')),
          h('div', { style: styles.hint }, reason));
      }

      const meta = block.meta && block.meta.kind ? block.meta : null;
      if (!meta) return null;

      const children = [];
      const dimensionRows = (meta.dimensions ?? []).map((dimension) => h('div', { key: dimension.title, style: styles.cardRow },
        h('span', { style: styles.label }, dimension.title),
        h('div', { style: styles.barTrack },
          h('div', { style: { ...styles.barFill, width: `${Math.max(0, Math.min(100, dimension.score))}%` } })),
        h('span', { style: { ...styles.hint, textAlign: 'right' } }, `${dimension.score}`)));

      const platformRows = (meta.platforms ?? []).map((platform) => h('div', { key: platform.title, style: styles.cardRow },
        h('span', { style: styles.label }, platform.title),
        h('div', { style: styles.barTrack },
          h('div', { style: { ...styles.barFill, width: `${Math.max(0, Math.min(100, platform.total))}%` } })),
        h('span', { style: { ...styles.hint, textAlign: 'right' } }, `${platform.total}`)));

      const actionRows = (meta.actions ?? []).map((action) => h('div', { key: action.ruleId, style: styles.cardItem },
        h('span', { style: styles.cardStrong }, `${action.dimensionTitle} · ${action.title}`),
        action.effortLabel ? h('span', { style: styles.effortTag }, ` ${action.effortLabel}`) : null,
        ` — ${action.evidence}`));

      const delta = meta.comparison;
      children.push(h('div', { key: 'head', style: { display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' } },
        h('span', { style: styles.cardValue }, meta.kind === 'geo-fix-plan' ? `${meta.actionCount}` : `${meta.total}`),
        h('span', { style: styles.cardCap }, meta.kind === 'geo-fix-plan' ? t('cardActions') : `${meta.grade} · / 100`),
        h('a', {
          href: meta.url, target: '_blank', rel: 'noreferrer',
          style: { ...styles.mono, fontSize: 12, color: 'var(--dsw-alias-brand-primary, #0969da)' },
        }, meta.url)));

      if (delta && typeof delta.totalDelta === 'number') {
        children.push(h('div', {
          key: 'delta',
          style: { ...styles.hint, color: delta.totalDelta >= 0 ? 'var(--dsw-alias-state-success-primary, #1a7f37)' : 'var(--dsw-alias-state-error-primary, #cf222e)' },
        }, `${t('cardDelta')} ${delta.before} → ${delta.after} (${delta.totalDelta >= 0 ? '+' : ''}${delta.totalDelta})`));
      }

      const pillarRows = (meta.pillars ?? []).map((pillar) => h('div', { key: pillar.title, style: styles.cardRow },
        h('span', { style: styles.label }, pillar.title),
        h('div', { style: styles.barTrack },
          h('div', { style: { ...styles.barFill, width: `${Math.max(0, Math.min(100, pillar.score))}%` } })),
        h('span', { style: { ...styles.hint, textAlign: 'right' } }, `${pillar.score}`)));

      if (pillarRows.length > 0) {
        children.push(h('div', { key: 'pillars', style: { marginTop: 6 } },
          h('div', { style: styles.sectionLabel }, t('cardPillars')),
          pillarRows));
      }
      if (dimensionRows.length > 0) children.push(h('div', { key: 'dimensions' }, dimensionRows));
      if (platformRows.length > 0) {
        children.push(h('div', { key: 'platforms', style: { marginTop: 6 } },
          h('div', { style: styles.sectionLabel }, t('cardPlatforms')),
          platformRows));
      }
      if (actionRows.length > 0) {
        children.push(h('div', { key: 'actions', style: { marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 } },
          h('div', { style: styles.sectionLabel }, t('cardActions')),
          actionRows));
      }
      if (meta.paths && meta.paths.report) {
        children.push(h('div', { key: 'paths', style: { ...styles.hint, marginTop: 6 } },
          h('span', { style: styles.mono }, meta.paths.report)));
      }
      return h('div', { style: styles.card }, children);
    }

    function summarizeArgs(args) {
      try {
        const parsed = typeof args === 'string' ? JSON.parse(args) : args;
        return parsed && parsed.url ? parsed.url : '';
      } catch {
        return '';
      }
    }

    function remoteSettings(ctx) {
      const remote = ctx.remote;
      if (!remote || !remote.settings) throw new Error('settings service unavailable');
      return remote.settings;
    }

    function isNotFound(error) {
      const text = `${error && error.code ? error.code : ''} ${error && error.message ? error.message : ''}`;
      return /not.?found|ENOENT|lookup-not-found/i.test(text);
    }

    async function readNamespace(ctx) {
      const result = await remoteSettings(ctx).describe();
      if (!result || result.ok !== true) {
        throw new Error(result && result.error ? result.error.message : 'settings describe failed');
      }
      const value = result.value;
      const namespace = value.namespaces.find((entry) => entry.ns === NS);
      if (!namespace) {
        throw new Error(`settings namespace "${NS}" not found — if the plugin was just installed, restart DSH`);
      }
      return {
        writable: Boolean(value.writable),
        revision: namespace.revision,
        values: namespace.value ?? {},
      };
    }

    async function writeNamespace(ctx, patch, revision) {
      const result = await remoteSettings(ctx).update(NS, patch, revision);
      if (!result || result.ok !== true) {
        throw new Error(result && result.error ? result.error.message : 'settings update failed');
      }
      const view = result.value;
      if (view && view.value) {
        return { writable: true, revision: view.revision, values: view.value };
      }
      return readNamespace(ctx);
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.settings'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), 'dsh-geo: settings dictionaries');
        const t = ctx.locale.bind(NS);

        // The card appears where the model's call appears: inside the transcript.
        // It renders from the tool's presentation payload, so it never parses prose.
        for (const toolName of ['geo_scan', 'geo_fix_plan']) {
          ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
            name: 'tool.call.toolview',
            key: toolName,
          }, (props) => GeoToolCard({ ...props, toolName })));
        }

        // Settings holds configuration only; the results live in the transcript.
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: NS,
          order: 35,
          label: () => t('nav'),
          locale: NS,
          inject: () => ({
            load: () => readNamespace(ctx),
            save: (patch, revision) => writeNamespace(ctx, patch, revision),
          }),
        }, GeoPanel));
      },
    };
  },
});