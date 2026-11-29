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
        nav: '网站可见性体检',
        title: '网站可见性体检设置',
        lede: '这里只配置扫描行为和报告位置，不对应任何具体网站；站点数据由每次 geo_scan 产生。改动立即生效，不影响评分规则。',
        tools: '可用工具',
        toolsHint: '在对话里让 agent 扫描站点、生成修复清单，改完代码后再扫一次对比分数。报告写入工作区里配置的报告目录（默认 .dsh-geo/）。',
        crawl: '抓取',
        maxPages: '抓取页数上限',
        maxPagesHint: '1–50，默认 6。页数越多耗时越长，不会让分数自动变高。',
        respectRobots: '遵守 robots.txt',
        respectRobotsHint: '默认开启。关闭只适用于你自己拥有、且确认可以绕过 robots 的站点。',
        rateLimitMs: '同主机请求间隔（毫秒）',
        rateLimitMsHint: '默认 250。robots.txt 的 Crawl-delay 只会把间隔调大（上限 5 秒）。',
        timeoutMs: '单请求超时（毫秒）',
        timeoutMsHint: '默认 10000。这是单个请求的整体截止时间（含慢速正文），不是整次扫描的上限。',
        maxBytes: '单响应体积上限（字节）',
        maxBytesHint: '默认 1500000（约 1.5 MB）。超出会截断并标记 truncated。',
        reportDir: '报告目录',
        reportDirHint: '相对工作区，必须位于 .dsh-geo/ 内。默认 .dsh-geo。',
        targets: '目标范围',
        permitPrivate: '允许本机 / 私网目标',
        permitPrivateHint: '默认关闭。开启后，工具调用仍需显式传入 allow_private，才会扫描回环或私网地址。',
        permitPrivateWarning: '仅对你自己拥有的开发/预发站点开启；云元数据地址始终拒绝。',
        save: '保存设置',
        saving: '保存中…',
        loading: '读取中…',
        saved: '已保存。下一次工具调用会使用新设置。',
        invalidNumber: '请填写有效数字（范围见提示）。',
        invalidDir: '报告目录必须是 .dsh-geo 或 .dsh-geo/ 下的子目录。',
        noChanges: '没有需要保存的改动。',
        conflictReloaded: '设置已在别处被修改，已重新读取最新值；请确认后再次保存。',
        reload: '重新读取',
        readOnly: '当前配置文件不接受写入，设置只能通过 cordis.patch.yml 修改。',
        loadError: '读取设置失败',
        saveError: '保存失败',
        unavailable: '设置服务不可用，无法在面板中修改。',
        badge: '可复现规则评分 · 不预测排名',
        navDashboard: '可见性效果看板',
        dashTitle: '可见性效果看板',
        dashSite: '体检站点',
        dashLede: '下面所有数据都针对上方这一个站点，来自本地 .dsh-geo/ 扫描历史。这不是 GSC 或 Perplexity 的流量数据，真实曝光与点击请到对应平台查看。',
        dashScore: '总分',
        dashDelta: '较上次',
        dashDimensions: '五维',
        dashTrend: '分数趋势',
        dashRecent: '最近扫描',
        dashFixed: '已修复',
        dashRegressed: '回归',
        dashStill: '仍未通过',
        dashActions: '优先修复',
        dashEmpty: '还没有体检记录',
        dashEmptyHint: '在会话里让 agent 运行 geo_scan，或执行 dsh-geo scan --save；之后这里会显示分数趋势与五维变化。',
        dashNoSession: '没有可用的会话工作区',
        dashNoSessionHint: '先打开一个会话，在其中运行 geo_scan。',
        dashError: '读取看板失败',
        dashRefresh: '刷新',
        dashWorkspace: '工作区',
        dashUpdated: '更新于',
        dashNoData: '暂无数据',
        dashScans: '次扫描',
        dashPlatforms: '平台适配（参考，不计入总分）',
      },
      en: {
        nav: 'Website visibility audit',
        title: 'Website visibility audit settings',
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
        navDashboard: 'Visibility dashboard',
        dashTitle: 'Visibility dashboard',
        dashSite: 'Audited site',
        dashLede: 'Everything below describes the single site above, from local .dsh-geo/ scan history. This is not GSC or Perplexity traffic data; see those platforms for real impressions and clicks.',
        dashScore: 'Score',
        dashDelta: 'vs previous',
        dashDimensions: 'Dimensions',
        dashTrend: 'Score trend',
        dashRecent: 'Recent scans',
        dashFixed: 'Fixed',
        dashRegressed: 'Regressed',
        dashStill: 'Still failing',
        dashActions: 'Top fixes',
        dashEmpty: 'No audits yet',
        dashEmptyHint: 'Ask the agent to run geo_scan, or run dsh-geo scan --save; the trend and dimension history will appear here.',
        dashNoSession: 'No session workspace available',
        dashNoSessionHint: 'Open a session and run geo_scan there first.',
        dashError: 'Could not read the dashboard',
        dashRefresh: 'Refresh',
        dashWorkspace: 'Workspace',
        dashUpdated: 'Updated',
        dashNoData: 'No data yet',
        dashScans: 'scans',
        dashPlatforms: 'Platform profiles (reference, not in Core score)',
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
      { key: 'permitPrivateTargets', kind: 'checkbox', label: 'permitPrivateTargets', hint: 'permitPrivateHint' },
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
      dashGrid: { display: 'flex', flexWrap: 'wrap', gap: 12 },
      dashCard: {
        flex: '1 1 180px', minWidth: 160, padding: '14px 16px', borderRadius: 10,
        border: '1px solid var(--dsw-alias-border-l2, #d0d7de)',
        background: 'var(--dsw-alias-bg-layer-1, #ffffff)',
      },
      dashValue: { fontSize: 30, fontWeight: 700, lineHeight: 1.1, color: 'var(--dsw-alias-label-primary, #1f2328)' },
      dashCap: { fontSize: 12, color: 'var(--dsw-alias-label-tertiary, #6e7781)', marginBottom: 6 },
      dashDelta: { fontSize: 12, marginTop: 4 },
      barTrack: {
        height: 8, borderRadius: 999, overflow: 'hidden',
        background: 'var(--dsw-alias-bg-layer-2, #f6f8fa)', width: '100%',
      },
      barFill: { height: '100%', borderRadius: 999, background: 'var(--dsw-alias-brand-primary, #0969da)' },
      dashRow: { display: 'grid', gridTemplateColumns: '88px 1fr 72px', gap: 10, alignItems: 'center', padding: '5px 0' },
      dashList: { display: 'flex', flexDirection: 'column', gap: 6 },
      dashItem: { fontSize: 12, lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary, #59636e)' },
      dashStrong: { fontWeight: 600, color: 'var(--dsw-alias-label-primary, #1f2328)' },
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

    function formatTime(value) {
      if (!value) return '—';
      return String(value).replace('T', ' ').replace(/\.\d+Z$/, ' UTC').replace(/Z$/, ' UTC');
    }

    function signed(value) {
      if (value === 0) return '0';
      return value > 0 ? `+${value}` : String(value);
    }

    function Sparkline(props) {
      const { trend, label } = props;
      const values = trend.map((entry) => entry.total);
      if (values.length < 2) {
        return h('div', { style: { ...styles.hint, padding: '18px 0' } }, props.emptyLabel);
      }
      const width = 640;
      const height = 160;
      const pad = 18;
      const x = (index) => pad + (index * (width - pad * 2)) / (values.length - 1);
      const y = (value) => height - pad - (Math.max(0, Math.min(100, value)) / 100) * (height - pad * 2);
      const points = values.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
      const area = `M ${pad},${height - pad} L ${points.replaceAll(' ', ' L ')} L ${width - pad},${height - pad} Z`;
      const first = trend[0];
      const last = trend[trend.length - 1];
      const children = [
        h('path', { key: 'area', d: area, fill: 'var(--dsw-alias-brand-primary, #0969da)', opacity: 0.12 }),
        h('polyline', {
          key: 'line', points, fill: 'none',
          stroke: 'var(--dsw-alias-brand-primary, #0969da)', strokeWidth: 2.5,
          strokeLinejoin: 'round', strokeLinecap: 'round',
        }),
        h('circle', { key: 'dot', cx: x(values.length - 1), cy: y(last.total), r: 4, fill: 'var(--dsw-alias-brand-primary, #0969da)' }),
        h('text', { key: 'start', x: pad, y: height - 2, fontSize: 10, fill: 'var(--dsw-alias-label-tertiary, #6e7781)' }, formatTime(first.scannedAt).slice(0, 10)),
        h('text', { key: 'end', x: width - pad, y: height - 2, textAnchor: 'end', fontSize: 10, fill: 'var(--dsw-alias-label-tertiary, #6e7781)' }, formatTime(last.scannedAt).slice(0, 10)),
        h('text', { key: 'value', x: width - pad, y: 14, textAnchor: 'end', fontSize: 11, fill: 'var(--dsw-alias-label-secondary, #59636e)' }, `${last.total} / 100`),
      ];
      return h('svg', {
        viewBox: `0 0 ${width} ${height}`,
        role: 'img',
        'aria-label': label,
        style: { width: '100%', height: 160, display: 'block' },
      }, children);
    }

    function GeoDashboard(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key;
      const [state, setState] = React.useState({ status: 'loading', data: null, error: null, session: null, workspace: null });
      const [refreshing, setRefreshing] = React.useState(false);

      const load = React.useCallback(async (manual = false) => {
        if (manual) setRefreshing(true);
        try {
          const next = await props.loadDashboard();
          setState(next);
        } catch (error) {
          setState((previous) => ({ ...previous, status: 'error', error: error && error.message ? error.message : String(error) }));
        } finally {
          if (manual) setRefreshing(false);
        }
      }, [props]);

      React.useEffect(() => {
        void load();
        const timer = setInterval(() => { void load(); }, 15000);
        return () => clearInterval(timer);
      }, []);

      const children = [];
      const auditedSite = state.data && state.data.url ? state.data.url : null;
      children.push(h('div', { key: 'head', style: { display: 'flex', flexDirection: 'column', gap: 8 } },
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 } },
          h('h2', { style: styles.title }, t('dashTitle')),
          h('button', {
            type: 'button', style: styles.ghost, disabled: refreshing,
            onClick: () => { void load(true); },
          }, refreshing ? t('loading') : t('dashRefresh'))),
        auditedSite
          ? h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' } },
            h('span', { style: styles.dashCap }, `${t('dashSite')}：`),
            h('a', {
              href: auditedSite,
              target: '_blank',
              rel: 'noreferrer',
              style: { ...styles.mono, fontSize: 14, fontWeight: 600, color: 'var(--dsw-alias-brand-primary, #0969da)' },
            }, auditedSite))
          : null,
        h('p', { style: styles.lede }, t('dashLede')),
        state.session && state.session.cwd
          ? h('div', { style: styles.hint },
            `${t('dashWorkspace')}: `,
            h('span', { style: styles.mono }, state.session.cwd.split('/').filter(Boolean).pop() || state.session.cwd))
          : null));

      if (state.status === 'loading' && !state.data) {
        children.push(h('div', { key: 'loading', style: { ...styles.hint, padding: 8 } }, t('loading')));
        return h('div', { style: styles.page }, children);
      }
      if (state.status === 'error') {
        children.push(h('div', { key: 'error', role: 'alert', style: { ...styles.card, ...styles.error } },
          `${t('dashError')}: ${state.error}`));
        return h('div', { style: styles.page }, children);
      }
      if (state.status === 'no-session') {
        children.push(h('div', { key: 'no-session', style: styles.card },
          h('div', { style: { ...styles.label, marginBottom: 4 } }, t('dashNoSession')),
          h('div', { style: styles.hint }, t('dashNoSessionHint'))));
        return h('div', { style: styles.page }, children);
      }
      if (state.status === 'empty') {
        children.push(h('div', { key: 'empty', style: styles.card },
          h('div', { style: { ...styles.label, marginBottom: 4 } }, t('dashEmpty')),
          h('div', { style: styles.hint }, t('dashEmptyHint'))));
        return h('div', { style: styles.page }, children);
      }

      const dashboard = state.data;
      const current = dashboard.current;
      const delta = dashboard.delta;
      const moduleCard = (key, caption, value, extra) => h('div', { key, style: styles.dashCard },
        h('div', { style: styles.dashCap }, caption),
        h('div', { style: styles.dashValue }, value),
        extra ?? null);

      children.push(h('div', { key: 'cards', style: styles.dashGrid },
        moduleCard('score', t('dashScore'), `${current.total} / 100`, h('div', {
          style: { ...styles.dashDelta, color: delta && delta.total !== 0 ? (delta.total > 0 ? 'var(--dsw-alias-state-success-primary, #1a7f37)' : 'var(--dsw-alias-state-error-primary, #cf222e)') : 'var(--dsw-alias-label-tertiary, #6e7781)' },
        }, `${current.grade} · ${delta ? `${t('dashDelta')} ${signed(delta.total)}` : t('dashNoData')}`)),
        moduleCard('fixed', t('dashFixed'), delta ? String(delta.fixed.length) : '—'),
        moduleCard('regressed', t('dashRegressed'), delta ? String(delta.regressed.length) : '—'),
        moduleCard('still', t('dashStill'), delta ? String(delta.stillFailing) : '—')));

      children.push(h('div', { key: 'trend', style: styles.card },
        h('div', { style: styles.sectionLabel }, t('dashTrend')),
        h(Sparkline, {
          trend: dashboard.trend ?? [],
          label: t('dashTrend'),
          emptyLabel: t('dashNoData'),
        }),
        h('div', { style: { ...styles.hint, marginTop: 4 } }, `${(dashboard.trend ?? []).length} ${t('dashScans')}`)));

      const dimensionMap = new Map((dashboard.previous?.dimensions ?? []).map((dimension) => [dimension.id, dimension]));
      children.push(h('div', { key: 'dimensions', style: styles.card },
        h('div', { style: styles.sectionLabel }, t('dashDimensions')),
        (current.dimensions ?? []).map((dimension) => {
          const before = dimensionMap.get(dimension.id);
          const diff = before ? before.after - before.before : null;
          return h('div', { key: dimension.id, style: styles.dashRow },
            h('span', { style: styles.label }, dimension.title),
            h('div', { style: styles.barTrack },
              h('div', { style: { ...styles.barFill, width: `${Math.max(0, Math.min(100, dimension.score))}%` } })),
            h('span', { style: { ...styles.hint, textAlign: 'right' } },
              dimension.scored === false ? '—' : `${dimension.score}`,
              diff === null || dimension.scored === false ? '' : ` (${signed(diff)})`));
        })));

      if ((current.platforms ?? []).length > 0) {
        children.push(h('div', { key: 'platforms', style: styles.card },
          h('div', { style: styles.sectionLabel }, t('dashPlatforms')),
          current.platforms.map((platform) => h('div', { key: platform.id, style: styles.dashRow },
            h('span', { style: styles.label }, platform.title),
            h('div', { style: styles.barTrack },
              h('div', { style: { ...styles.barFill, width: `${Math.max(0, Math.min(100, platform.total))}%` } })),
            h('span', { style: { ...styles.hint, textAlign: 'right' } }, `${platform.total}`)))));
      }

      if ((dashboard.actions ?? []).length > 0) {
        children.push(h('div', { key: 'actions', style: styles.card },
          h('div', { style: styles.sectionLabel }, t('dashActions')),
          h('div', { style: styles.dashList },
            dashboard.actions.map((action) => h('div', { key: action.ruleId, style: styles.dashItem },
              h('span', { style: styles.dashStrong }, `${action.dimensionTitle} · ${action.title}`),
              ` — ${action.evidence}`)))));
      }

      const recent = [...(dashboard.trend ?? [])].reverse().slice(0, 8);
      if (recent.length > 0) {
        children.push(h('div', { key: 'recent', style: styles.card },
          h('div', { style: styles.sectionLabel }, t('dashRecent')),
          h('div', { style: styles.dashList },
            recent.map((entry) => h('div', { key: `${entry.scannedAt}-${entry.total}`, style: { ...styles.dashItem, display: 'flex', justifyContent: 'space-between', gap: 12 } },
              h('span', null, formatTime(entry.scannedAt)),
              h('span', null, h('span', { style: styles.dashStrong }, `${entry.total}`), ` ${entry.grade}`))))));
      }

      return h('div', { style: styles.page }, children);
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

    async function readDashboard(ctx) {
      if (!ctx.remote || !ctx.remote.workspaceFiles || !ctx.sessions) {
        throw new Error('workspace file service unavailable');
      }
      const snapshot = ctx.sessions.list.getSnapshot();
      const sessions = Object.values(snapshot.byId)
        .filter((session) => session.cwd)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 6);
      if (sessions.length === 0) return { status: 'no-session', data: null, error: null, session: null };

      let lastError = null;
      for (const session of sessions) {
        const result = await ctx.remote.workspaceFiles.readBytes(session.id, '.dsh-geo/dashboard.json', {});
        if (!result || result.ok !== true) {
          lastError = result && result.error ? result.error : { message: 'workspace read failed' };
          if (isNotFound(lastError)) continue;
          throw new Error(lastError.message || 'workspace read failed');
        }
        const bytes = result.value && result.value.data !== undefined ? result.value.data : result.value;
        const text = new TextDecoder().decode(bytes);
        return {
          status: 'ready',
          data: JSON.parse(text),
          error: null,
          session: { id: session.id, cwd: session.cwd },
        };
      }
      return {
        status: 'empty',
        data: null,
        error: lastError ? lastError.message : null,
        session: { id: sessions[0].id, cwd: sessions[0].cwd },
      };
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
      inject: ['slots', 'locale', 'remote', 'remote.settings', 'sessions', 'remote.workspaceFiles'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), 'dsh-geo: settings dictionaries');
        const t = ctx.locale.bind(NS);

        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'geo-dashboard',
          order: 34,
          label: () => t('navDashboard'),
          locale: NS,
          inject: () => ({
            loadDashboard: () => readDashboard(ctx),
          }),
        }, GeoDashboard));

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