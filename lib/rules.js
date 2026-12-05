/**
 * The GEO rubric: a fixed, deterministic catalog of checks.
 *
 * Nothing here calls a model or a clock of its own: every check reads only the
 * scan artifact (plus the caller's `now` for freshness). Rules are the single
 * source of truth for weights, findings, and the fix catalogue.
 *
 * Status semantics:
 *  - pass: full weight
 *  - warn: half weight (partial evidence)
 *  - fail: zero weight
 *  - skip: excluded from the denominator (not applicable)
 */

import {
  classifySameAs, danglingIdReferences, declaredEntities, idReferences, idsByEntityName, kindsById,
  nameVisibleOnPage,
} from './entity.js';
import { AI_CRAWLER_BEHAVIOR, AI_CRAWLER_ROLE } from './robots.js';
import { checkPageTypeSchema, checkSchemaCompleteness } from './schema.js';

export const RUBRIC_VERSION = 'geo-rubric@7';

/**
 * How much work a fix is, and which failures usually share one fix.
 *
 * Neither value is measured from the page: `effort` is an engineering judgement
 * and `rootCause` is a grouping of rules that tend to fail together. They are
 * used only to order and group the repair list — never in scoring, so the audit
 * stays deterministic and every number stays traceable to evidence.
 */
export const EFFORT_ORDER = { trivial: 0, moderate: 1, architectural: 2 };

/**
 * Identity of the repair-list ordering.
 *
 * Two scans of the same site can return different lists for one reason only:
 * the ordering changed between the runs. A bare version number cannot tell a
 * site owner that, so the ordering carries its own version and every report
 * states it next to the score's rubric version.
 */
export const ACTION_SORT_VERSION = 'sort@2';

export const EFFORT_LABEL = {
  trivial: '改几行',
  moderate: '改模板或内容',
  architectural: '动架构',
};

/**
 * Attach the advisory ordering data to a raw finding.
 *
 * Both the score report and the fix plan expose an action list, and they must
 * agree: two different orderings for the same findings would make the fix plan
 * contradict the summary beside it.
 *
 * @param {object} finding - One evaluated rule.
 * @param {number} impact - Total-score points this fix would recover (see `actionImpact`).
 */
export function toAction(finding, impact) {
  const rule = RULES.find((entry) => entry.id === finding.id);
  const effort = rule?.effort ?? 'moderate';
  return {
    ruleId: finding.id,
    dimension: finding.dimension,
    title: finding.title,
    status: finding.status,
    weight: finding.weight,
    evidence: finding.evidence,
    fix: finding.fix,
    impact,
    effort,
    effortLabel: EFFORT_LABEL[effort],
    rootCause: rule?.rootCause ?? 'other',
  };
}

/**
 * How many total-score points fixing this finding would recover.
 *
 * A dimension's score is a percentage of the applicable rule weight, so one
 * rule is worth `weight / applicableWeight` of that dimension, and the
 * dimension contributes `dimensionWeight` percent of the total. Expressing the gap in
 * total points (instead of a dimensionless weight product) is what makes the
 * order checkable: the reader can add the numbers up and compare them with the
 * score they were given.
 *
 * @param {object} finding - one evaluated rule.
 * @param {{weight: number, applicableWeight: number}} dimension - the scored dimension.
 */
export function actionImpact(finding, dimension) {
  const applicable = dimension?.applicableWeight ?? 0;
  const dimensionWeight = dimension?.weight ?? 0;
  if (applicable <= 0 || dimensionWeight <= 0) return 0;
  const factor = finding.status === 'fail' ? 1 : finding.status === 'warn' ? 0.5 : 0;
  return Math.round((factor * finding.weight * (dimensionWeight / applicable)) * 10) / 10;
}

/**
 * Order actions by the score they would recover, largest first.
 *
 * `impact` is expressed in total-score points, so the order is checkable
 * against the score itself: a reader who sees a +3.8 fix above three +1.5
 * fixes can verify the numbers instead of trusting the sort. Cost and root
 * cause are engineering judgement, so they only break ties — a cheaper fix of
 * equal impact comes first, and an equal-impact fix shared by a larger
 * root-cause group comes first because one change clears all of them. Neither
 * field ever moves a lower-impact item above a higher-impact one.
 */
export function orderActions(actions) {
  const groupSize = new Map();
  for (const action of actions) {
    groupSize.set(action.rootCause, (groupSize.get(action.rootCause) ?? 0) + 1);
  }
  const effortRank = (action) => EFFORT_ORDER[action.effort] ?? 1;
  return actions.slice().sort((a, b) => b.impact - a.impact
    || effortRank(a) - effortRank(b)
    || (groupSize.get(b.rootCause) ?? 0) - (groupSize.get(a.rootCause) ?? 0)
    || (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0));
}

/**
 * The three optimisation pillars industry tools report separately.
 *
 * They are a second view over the same rules, never a second score: a rule
 * contributes to exactly one pillar, and the pillars explain which part of the
 * problem a finding belongs to. Adding a pillar does not change the Core total,
 * which stays the five-dimension weighted score.
 */
export const PILLARS = [
  {
    id: 'seo',
    title: 'SEO',
    summary: '传统搜索引擎：抓取、索引、元数据、规范 URL 与可发现性。',
  },
  {
    id: 'aeo',
    title: 'AEO',
    summary: '答案引擎：语音助手与摘要场景需要的可回答结构、问答与实体。',
  },
  {
    id: 'geo',
    title: 'GEO',
    summary: '生成式引擎：AI 爬虫策略、机器说明书、可引用性与时效。',
  },
];

export const DIMENSIONS = [
  {
    id: 'discoverability',
    title: '可发现性',
    weight: 25,
    summary: '爬虫能否找到、抓取并索引页面：robots、sitemap、canonical、内链。',
  },
  {
    id: 'parsability',
    title: '可解析性',
    weight: 20,
    summary: '不执行 JavaScript 时，页面结构与正文是否仍能被稳定解析。',
  },
  {
    id: 'citability',
    title: '可引用性',
    weight: 25,
    summary: '内容是否具备被 LLM 直接摘录的条件：问答结构、事实密度、来源、时效与作者。',
  },
  {
    id: 'trust',
    title: '实体与信任',
    weight: 15,
    summary: '站点身份是否可核实：HTTPS、组织 schema、联系方式、安全头与外部背书。',
  },
  {
    id: 'manifest',
    title: '机器说明书',
    weight: 15,
    summary: '面向机器读者的显式入口：llms.txt、结构化数据、OpenGraph、feed 与 Link 提示。',
  },
];

const MONTH_MS = 30.4375 * 24 * 60 * 60 * 1000;
const GENERIC_LINK_TEXT = new Set([
  'click here', 'click', 'here', 'read more', 'more', 'learn more', 'details',
  'link', 'this', '查看', '详情', '详情请见', '更多', '点击这里', '点击', '了解更多', '这里',
]);

function pass(evidence) {
  return { status: 'pass', evidence };
}

function warn(evidence) {
  return { status: 'warn', evidence };
}

function fail(evidence) {
  return { status: 'fail', evidence };
}

function skip(evidence) {
  return { status: 'skip', evidence };
}

function pageUrlOf(page) {
  try {
    return new URL(page.url);
  } catch {
    return null;
  }
}

function pathnameOf(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

function trimSlash(value) {
  const url = new URL(value);
  url.hash = '';
  let path = url.pathname;
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return `${url.origin}${path}${url.search}`;
}

function uniqueBy(list, keyFn) {
  const seen = new Set();
  const out = [];
  for (const entry of list) {
    const key = keyFn(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out;
}

function linkMatching(pages, pattern) {
  for (const page of pages) {
    if (!page.facts) continue;
    for (const link of page.facts.internalLinks) {
      const path = pathnameOf(link.href);
      if (pattern.test(path)) return { page, link };
    }
  }
  return null;
}

/**
 * Parse a date without depending on the machine timezone. Offset-less
 * date-times are pinned to UTC so two hosts with different TZ settings score
 * the same artifact identically.
 */
export function parseDateValue(value) {
  if (typeof value !== 'string') return Number.NaN;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return Date.parse(`${trimmed}T00:00:00Z`);
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?)(Z|[+-]\d{2}:?\d{2})?$/.exec(trimmed);
  if (!match) return Number.NaN;
  const zone = match[3] ?? 'Z';
  return Date.parse(`${match[1]}T${match[2]}${zone}`);
}

function parsedDates(facts) {
  const dates = [];
  for (const entry of facts.dateValues ?? []) {
    const value = typeof entry === 'string' ? entry : entry.value;
    if (typeof value !== 'string') continue;
    const time = parseDateValue(value);
    if (Number.isFinite(time)) dates.push({ time, value });
  }
  return dates.sort((a, b) => b.time - a.time);
}

function monthsAgo(from, now) {
  return Math.round(((now - from) / MONTH_MS) * 10) / 10;
}

function imageStats(factsPages) {
  let total = 0;
  let withAlt = 0;
  for (const page of factsPages) {
    for (const image of page.facts.images) {
      total += 1;
      if (image.hasAlt) withAlt += 1;
    }
  }
  return { total, withAlt };
}

function jsonLdBlocks(factsPages) {
  return factsPages.flatMap((page) => page.facts.jsonLd.map((block) => ({ page, block })));
}

function orgEntities(factsPages) {
  return factsPages.flatMap((page) => page.facts.orgEntities.map((entity) => ({ page, entity })));
}

/** Directive names that take a value or stand alone in robots syntax. */
const ROBOTS_DIRECTIVES = new Set([
  'noindex', 'nofollow', 'none', 'nosnippet', 'noarchive', 'noimageindex',
  'notranslate', 'indexifembedded', 'noodp', 'noydir',
]);

/**
 * Bare hostname of a URL, without `www.`, or null when it cannot be parsed.
 * @param {string} value
 */
function hostOf(value) {
  try {
    return new URL(String(value)).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

/**
 * The robots directives that actually apply to Google.
 *
 * `<meta name="robots">` and `<meta name="googlebot">` are unscoped; an
 * `X-Robots-Tag` entry may be scoped to one bot (`bingbot: nosnippet`), and a
 * directive aimed at Bing must not change a Google verdict.
 * @param {object|null} primary
 * @returns {string[]} lowercase directive tokens.
 */
function googleDirectives(primary) {
  const tokens = [];
  const add = (value) => {
    for (const part of String(value ?? '').toLowerCase().split(/[,\s]+/)) if (part) tokens.push(part);
  };
  add(primary?.facts?.robotsMeta);
  add(primary?.facts?.googlebotMeta);
  const header = String(primary?.headers?.['x-robots-tag'] ?? '').toLowerCase();
  for (const rawEntry of header.split(',')) {
    const entry = rawEntry.trim();
    if (!entry) continue;
    const colon = entry.indexOf(':');
    if (colon > 0) {
      const scope = entry.slice(0, colon).trim();
      const value = entry.slice(colon + 1).trim();
      const isDirective = ROBOTS_DIRECTIVES.has(scope) || scope.startsWith('max-');
      if (!isDirective) {
        if (scope.includes('googlebot')) add(value);
        continue;
      }
    }
    add(entry);
  }
  return tokens;
}

function googleNoindex(directives) {
  return directives.includes('noindex') || directives.includes('none');
}

/**
 * Evaluate every rule once.
 * @param {{scan: object, primary: object|null, pages: object[], factsPages: object[], now: Date|string|number}} ctx
 */
export function evaluateRules(ctx) {
  return RULES.map((rule) => {
    let outcome;
    try {
      outcome = rule.evaluate(ctx);
    } catch (error) {
      outcome = fail(`规则执行异常：${error?.message ?? String(error)}`);
    }
    if (!outcome || !['pass', 'warn', 'fail', 'skip'].includes(outcome.status)) {
      outcome = fail('规则未返回有效结论');
    }
    return {
      id: rule.id,
      dimension: rule.dimension,
      weight: rule.weight,
      title: rule.title,
      status: outcome.status,
      evidence: outcome.evidence ?? '',
      fix: rule.fix,
      action: rule.action ?? rule.fix,
    };
  });
}

/**
 * @typedef {object} Rule
 * @property {string} id
 * @property {string} dimension
 * @property {number} weight
 * @property {string} title
 * @property {string} fix
 * @property {(ctx: object) => {status: string, evidence: string}} evaluate
 */

/** @type {Rule[]} */
export const RULES = [
  // ---------------------------------------------------------------- 可发现性
  {
    id: 'disc.robots-present',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'crawler-policy',
    dimension: 'discoverability',
    weight: 3,
    title: 'robots.txt 可访问',
    fix: '在站点根目录发布 robots.txt，声明 Sitemap 与 AI 爬虫策略；返回 200 且为纯文本。',
    evaluate({ scan }) {
      if (scan.robots.found) return pass(`HTTP ${scan.robots.status}，${scan.robots.text.length} 字节`);
      if (scan.robots.status === 0) return fail('抓取失败，没有可读的 robots.txt');
      return fail(`HTTP ${scan.robots.status}，没有可用的 robots.txt`);
    },
  },
  {
    id: 'disc.robots-not-blocking-site',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'crawler-policy',
    dimension: 'discoverability',
    weight: 4,
    title: 'robots.txt 未封禁站点',
    fix: '删掉对 Disallow: / 的全局封禁；只对确实需要保密的路径单独设置规则。',
    evaluate({ scan }) {
      if (scan.blockedByRobots) {
        if (scan.blockedReason === 'robots-unreachable') {
          return fail('robots.txt 无法访问（网络错误或 5xx），按 RFC 9309 视为禁止抓取');
        }
        return fail(`robots.txt 拒绝扫描 UA 抓取 ${scan.robotsBlockedAt ?? scan.startUrl}`);
      }
      if (scan.robots.blocksEverything) return fail('robots.txt 对 User-agent: * 执行 Disallow: /');
      return pass(scan.robots.found ? '扫描 UA 可抓取入口页' : '无 robots.txt，默认允许抓取');
    },
  },
  {
    id: 'disc.ai-crawler-policy',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'crawler-policy',
    dimension: 'discoverability',
    weight: 3,
    title: 'AI 爬虫策略明确',
    fix: '若要被 AI 搜索检索，保持 OAI-SearchBot（ChatGPT）、Claude-SearchBot（Claude）、PerplexityBot（Perplexity）、Applebot（Spotlight/Siri/Safari）可抓取；训练用途的 GPTBot / ClaudeBot / Google-Extended / Applebot-Extended 可以单独拒绝，不影响搜索可见性。OpenAI、Perplexity 与 Google 说明 robots.txt 改动约 24 小时生效（Anthropic、Apple 未公布时间）。',
    evaluate({ scan }) {
      if (!scan.robots.found) return skip('没有 robots.txt，默认允许所有爬虫；是否声明 AI 策略是可选选择');
      const named = scan.robots.aiCrawlers.filter((entry) => entry.status !== 'unmentioned');
      if (named.length === 0) {
        // A `Disallow: /` under `*` blocks every unnamed crawler too. That is a
        // site-wide block, reported by the robots rule; repeating it here would
        // count one cause twice and describe it as "allowed".
        if (scan.robots.blocksEverything) return skip('robots.txt 的 * 组拒绝了全站；先修整站封禁，AI 爬虫策略不单独计分');
        return warn('robots.txt 未点名 AI 爬虫，全部继承 * 组（入口路径当前允许）；可显式化以便审计');
      }

      // What the site actually decides, per purpose. Blocking training crawlers
      // is a content decision that costs no search visibility; blocking the
      // search crawlers is what removes a site from AI answers. Judging both by
      // one "blocks AI" label would misread a deliberate policy as a defect.
      const deniedTraining = named.filter((entry) => entry.status === 'deny' && AI_CRAWLER_ROLE[entry.agent] === 'training');
      const allowedTraining = named.filter((entry) => entry.status === 'allow' && AI_CRAWLER_ROLE[entry.agent] === 'training');
      // Effective access, so a crawler the site never names still counts as
      // blocked when the `*` group denies the path.
      const searchEntries = scan.robots.aiCrawlers
        .filter((entry) => AI_CRAWLER_ROLE[entry.agent] === 'search')
        .map((entry) => ({ agent: entry.agent, blocked: entry.allowed === false }));
      const blockedSearch = searchEntries.filter((entry) => entry.blocked);
      const openSearch = searchEntries.filter((entry) => !entry.blocked);

      // User-triggered fetchers do not decide search inclusion, but the vendors
      // describe robots.txt differently for each of them (ignored, conditional,
      // or the documented opt-out), so the note is built per agent instead of
      // claiming one behavior for the whole class.
      const blockedFetchers = scan.robots.aiCrawlers
        .filter((entry) => AI_CRAWLER_ROLE[entry.agent] === 'fetcher' && entry.status === 'deny')
        .map((entry) => entry.agent);
      const fetcherNote = blockedFetchers.length > 0
        ? `；另拒绝了 ${blockedFetchers.length} 个用户触发型 fetcher：${blockedFetchers
          .map((agent) => `${agent}（${AI_CRAWLER_BEHAVIOR[agent] ?? '用途由厂商定义'}）`)
          .join('、')}`
        : '';

      // Crawlers whose operator publishes no purpose: reported, never assumed to
      // be training crawlers, because that is what the docs do not say.
      const blockedUnspecified = named
        .filter((entry) => entry.status === 'deny' && AI_CRAWLER_ROLE[entry.agent] === 'unspecified')
        .map((entry) => entry.agent);
      const unspecifiedNote = blockedUnspecified.length > 0
        ? `；另拒绝了 ${blockedUnspecified.length} 个用途未公开的爬虫：${blockedUnspecified
          .map((agent) => `${agent}（${AI_CRAWLER_BEHAVIOR[agent] ?? '厂商未公开用途'}）`)
          .join('、')}`
        : '';
      const extraNote = `${fetcherNote}${unspecifiedNote}`;

      if (blockedSearch.length === 0) {
        if (deniedTraining.length > 0) {
          return pass(`拒绝 ${deniedTraining.length} 个训练爬虫、保留 ${openSearch.length} 个搜索爬虫；这是常见的“不用于训练、但可被发现”策略，不影响 AI 搜索可见性${extraNote}`);
        }
        if (allowedTraining.length > 0) {
          return pass(`允许 ${allowedTraining.length} 个训练爬虫，且未阻止搜索爬虫${extraNote}`);
        }
        return pass(`未阻止任何搜索爬虫（${openSearch.map((entry) => entry.agent).join(', ')}）${extraNote}`);
      }

      if (openSearch.length > 0) {
        return warn(`搜索爬虫被部分阻止：${blockedSearch.map((entry) => entry.agent).join(', ')}；仍保留 ${openSearch.map((entry) => entry.agent).join(', ')}，AI 搜索可见性取决于被放行的那些${extraNote}`);
      }
      return fail(`所有 AI 搜索爬虫均被阻止（${blockedSearch.map((entry) => entry.agent).join(', ')}）；站点将难以出现在 ChatGPT / Claude / Perplexity / Apple 搜索中（OpenAI 明确说明被排除的站点不会出现在其搜索答案里，Anthropic 称可能降低可见性）。若是有意封闭可保留，但需接受这一后果${extraNote}`);
    },
  },
  {
    id: 'disc.googlebot-accessible',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'crawler-policy',
    dimension: 'discoverability',
    weight: 3,
    title: 'Googlebot 可抓取',
    fix: '在 robots.txt 中允许 Googlebot 与 Googlebot-Image 抓取公开页面；这是 Google Search（包括生成式 AI 功能）的前提。',
    evaluate({ scan }) {
      if (!scan.robots.found) return pass('无 robots.txt，默认允许 Googlebot');
      if (scan.robots.unreachable) return warn('robots.txt 无法访问，Googlebot 抓取可能暂停');
      const access = scan.robots.googlebot ?? { allowed: true, imageAllowed: true };
      if (access.allowed === false) {
        // Apple documents that its crawler follows Googlebot rules when Applebot
        // is not named, so this one block also removes the site from Apple search.
        return fail('robots.txt 明确禁止 Googlebot 抓取；Applebot 未被单独声明时会跟随 Googlebot 规则，Apple 设备上的搜索同样受影响');
      }
      if (access.imageAllowed === false) return warn('Googlebot 可抓取，但 Googlebot-Image 被禁止');
      return pass('robots.txt 允许 Googlebot 与 Googlebot-Image');
    },
  },
  {
    id: 'disc.ai-crawler-reachability',
    pillar: 'geo',
    effort: 'moderate',
    rootCause: 'crawler-policy',
    dimension: 'discoverability',
    weight: 2,
    title: 'AI 搜索爬虫能实际拿到页面',
    fix: 'robots.txt 允许不等于能拿到：Cloudflare「Block AI Scrapers」、WAF 自定义规则或 Bot Fight Mode 会在边缘返回 403 或挑战页。查防火墙日志，按各家公布的 IP 段放行搜索爬虫（openai.com/searchbot.json、perplexity.ai/perplexitybot.json、claude.com/crawling/bots.json）。',
    evaluate({ scan }) {
      const probes = (scan.probes ?? []).filter((probe) => !probe.skipped);
      if (probes.length === 0) {
        return skip('没有可探测的 AI 搜索爬虫：robots.txt 拒绝了它们，或本次未开启边缘探测');
      }
      // The probe comes from the auditor's IP, so a verdict is evidence of an
      // edge rule, not proof it applies to the crawler's own addresses.
      const caveat = '（以审计机 IP 发起，真实爬虫 IP 可能被单独放行，需用防火墙日志确认）';
      const reached = (probe) => (probe.status >= 200 && probe.status < 300)
        || (probe.redirect === 'same-origin' && probe.status >= 300 && probe.status < 400);
      // 401/403/404/451 are what UA-based blocks usually return; a 5xx only for
      // the bot UA (the audit UA got the page) is equally suspicious.
      const hard = probes.filter((probe) => probe.blocked || (probe.status >= 500 && probe.status !== 503));
      const challenged = probes.filter((probe) => probe.challenge && !hard.includes(probe));
      const throttled = probes.filter((probe) => probe.inconclusive && !hard.includes(probe));
      const unreached = probes.filter((probe) => !reached(probe)
        && !hard.includes(probe) && !challenged.includes(probe) && !throttled.includes(probe));
      if (hard.length > 0) {
        return fail(`robots.txt 允许，但以这些 UA 请求没拿到页面：${hard.map((probe) => `${probe.agent} HTTP ${probe.status}`).join('、')}${caveat}`);
      }
      if (challenged.length > 0) {
        return warn(`以这些 UA 请求拿到人机验证/挑战页：${challenged.map((probe) => probe.agent).join('、')}${caveat}`);
      }
      if (throttled.length > 0) {
        return warn(`以这些 UA 请求被限流或暂时不可用（HTTP ${throttled.map((probe) => probe.status).join('、')}），无法判断是否针对爬虫${caveat}`);
      }
      if (unreached.length > 0) {
        const detail = unreached.map((probe) => `${probe.agent} ${probe.status === 0 ? '无响应' : `HTTP ${probe.status}${probe.redirect === 'cross-origin' ? '（跨域跳转）' : ''}`}`).join('、');
        return warn(`以这些 UA 请求没有拿到入口页：${detail}${caveat}`);
      }
      return pass(`${probes.length} 个 AI 搜索爬虫 UA 都能取到入口页`);
    },
  },
  {
    id: 'disc.soft-404',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'http-semantics',
    dimension: 'discoverability',
    weight: 2,
    title: '不存在的 URL 返回真正的 404',
    fix: '让服务器对不存在的路径返回 404/410，而不是 200 的「未找到」页、SPA 回退或首页重定向。soft 404 会被抓取器当真实页面索引，浪费抓取预算并稀释质量信号。',
    evaluate({ scan }) {
      const soft = scan.soft404 ?? {};
      if (soft.kind === 'blocked') return skip('robots.txt 禁止探测不存在的路径');
      if (!soft.kind) return skip('本次未执行 soft 404 探测');
      if (soft.kind === 'missing') return pass(`探测路径返回 HTTP ${soft.status}`);
      if (soft.kind === 'soft') return fail(`不存在的路径返回 HTTP ${soft.status}，但内容是「未找到」页：这是 soft 404，抓取器会把它当真实页面`);
      if (soft.kind === 'ok-looking') return warn(`不存在的路径返回 HTTP ${soft.status} 且看起来是正常页面（常见于 SPA 回退），抓取器会把它当真实页面索引`);
      if (soft.kind === 'redirect') return warn('不存在的路径被重定向，可能把无效 URL 一律合并到首页');
      return warn(`探测失败（HTTP ${soft.status || '无响应'}）`);
    },
  },
  {
    id: 'disc.host-consistency',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'site-identity',
    dimension: 'discoverability',
    weight: 2,
    title: 'canonical 与 sitemap 使用正式域名',
    fix: 'canonical 与 sitemap 里只出现正式域名。预览/临时部署（*.vercel.app、*.pages.dev、*.netlify.app、localhost 等）必须 noindex，且不能被 canonical 或 sitemap 引用；否则搜索引擎会把权重记到预览域上。',
    evaluate({ scan, pages }) {
      const siteHost = hostOf(scan.startUrl);
      if (!siteHost) return skip('入口 URL 无法解析');
      // A local or loopback audit legitimately serves canonical URLs from the
      // same throwaway host; domain consistency is not a meaningful question there.
      if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(siteHost)) {
        return skip('审计目标是本地/回环地址，正式域名一致性不适用');
      }
      const PREVIEW_HOST = /(^|\.)(vercel\.app|netlify\.app|pages\.dev|herokuapp\.com|web\.app|firebaseapp\.com|github\.io|surge\.sh|onrender\.com|ngrok(-free)?\.app|trycloudflare\.com)$|^(localhost|127\.0\.0\.1)$/i;
      const previewHits = [];
      const otherHosts = [];
      const check = (url, source) => {
        const host = hostOf(url);
        if (!host || host === siteHost) return;
        if (PREVIEW_HOST.test(host)) previewHits.push(`${source} ${host}`);
        else otherHosts.push(`${source} ${host}`);
      };
      for (const page of pages) {
        if (!page.facts) continue;
        if (page.facts.canonical) check(page.facts.canonical, 'canonical');
      }
      // `sitemap.urls` is same-origin by construction; foreign <loc>s are kept
      // separately precisely so this rule can see them.
      for (const url of scan.sitemap?.urls ?? []) check(url, 'sitemap');
      for (const url of scan.sitemap?.foreignUrls ?? []) check(url, 'sitemap');
      if (previewHits.length > 0) {
        return fail(`预览/临时域名出现在正式声明里：${[...new Set(previewHits)].slice(0, 4).join('、')}；搜索引擎可能把这些 URL 当正式页面`);
      }
      if (otherHosts.length > 0) {
        return warn(`canonical 或 sitemap 使用了与入口不同的域名：${[...new Set(otherHosts)].slice(0, 4).join('、')}；若是有意的多域名策略可保留，否则统一到一个正式域名`);
      }
      return pass('canonical 与 sitemap 都指向入口域名');
    },
  },
  {
    id: 'disc.sitemap-present',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'sitemap',
    dimension: 'discoverability',
    weight: 3,
    title: 'XML sitemap 可用',
    fix: '发布 /sitemap.xml（或 sitemap index），每个 <url> 使用最终的可索引 URL，并在 robots.txt 里声明。',
    evaluate({ scan }) {
      if (scan.sitemap.found && scan.sitemap.valid) {
        return pass(`${scan.sitemap.urlCount} 个 URL（${scan.sitemap.url}）`);
      }
      if (scan.sitemap.found) return warn(`sitemap 可访问，但没有解析出有效 URL（${scan.sitemap.url ?? '未知地址'}）`);
      return fail('未找到可用的 XML sitemap（/sitemap.xml）');
    },
  },
  {
    id: 'disc.sitemap-declared',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'sitemap',
    dimension: 'discoverability',
    weight: 2,
    title: 'sitemap 已声明',
    fix: '在 robots.txt 增加 Sitemap: <绝对 URL>，或在首页 <link rel="sitemap"> / Link 响应头中声明。',
    evaluate({ scan, primary }) {
      if (scan.robots.sitemapDeclarations.length > 0) {
        return pass(`robots.txt 声明了 ${scan.robots.sitemapDeclarations.length} 个 sitemap`);
      }
      const viaHtml = primary?.facts?.alternateLinks.some((link) => link.rel.includes('sitemap'));
      const viaHeader = /rel\s*=\s*"?sitemap/i.test(primary?.headers?.link ?? '');
      if (viaHtml || viaHeader) return warn('sitemap 仅通过 HTML/Link 头声明，robots.txt 未声明');
      return fail('sitemap 未在 robots.txt 或页面中声明');
    },
  },
  {
    id: 'disc.sitemap-covers-pages',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'sitemap',
    dimension: 'discoverability',
    weight: 2,
    title: 'sitemap 覆盖已抓取页面',
    fix: '把被内链或导航暴露的可索引页面全部写进 sitemap，移除已 404/重定向的旧 URL。',
    evaluate({ scan, factsPages }) {
      if (!scan.sitemap.valid) return skip('没有可用 sitemap，覆盖率无从计算');
      if (scan.sitemap.urlsTruncated) return skip('sitemap 过大，已抽样 2000 条，覆盖率不可靠');
      if (factsPages.length === 0) return fail('未抓到 HTML 页面，无法计算覆盖');
      const listed = new Set(scan.sitemap.urls.map((url) => trimSlash(url)));
      const covered = factsPages.filter((page) => listed.has(trimSlash(page.url))).length;
      const ratio = covered / factsPages.length;
      const evidence = `${covered}/${factsPages.length} 个已抓取页面在 sitemap 中`;
      if (ratio >= 0.8) return pass(evidence);
      if (ratio >= 0.5) return warn(evidence);
      return fail(evidence);
    },
  },
  {
    id: 'disc.indexable',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'crawler-policy',
    dimension: 'discoverability',
    weight: 3,
    title: '入口页可索引',
    fix: '入口页返回 200；移除 meta robots 与 X-Robots-Tag 中的 noindex/nofollow。',
    evaluate({ primary, scan }) {
      if (!primary) {
        if (scan.blockedByRobots) return fail('入口页因 robots.txt 被跳过，无法索引');
        return fail('未抓取到 HTML 入口页');
      }
      if (primary.status !== 200) return fail(`入口页 HTTP ${primary.status}`);
      // `none` is the documented shorthand for `noindex, nofollow`; bot-scoped
      // header entries aimed at another crawler do not apply to Google.
      if (googleNoindex(googleDirectives(primary))) return fail('入口页存在 noindex 指令（meta robots / googlebot meta / X-Robots-Tag 中指向 Googlebot 的那条）');
      return pass('入口页 200，无 noindex 指令');
    },
  },
  {
    id: 'disc.ai-preview-controls',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'ai-preview',
    dimension: 'discoverability',
    weight: 2,
    title: 'AI 摘要不被展示控制挡住',
    fix: '如果希望内容进入 AI Overviews / AI Mode，正文页面不要使用 nosnippet、max-snippet:0 或整页 data-nosnippet：Google 只把「已索引且允许出 snippet」的页面当作生成式 AI 的输入。只对极少数敏感段落用 data-nosnippet 局部圈出，不要整页关闭。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const directives = googleDirectives(primary);
      // noindex already fails disc.indexable; a page that cannot be indexed has a
      // more fundamental problem than its snippet length.
      if (googleNoindex(directives)) {
        return skip('页面本身是 noindex（或 none）；先解决索引问题，展示控制不单独计分');
      }
      const noSnippet = directives.includes('nosnippet');
      const maxZero = directives.some((directive) => /^max-snippet:0$/.test(directive));
      const blocked = [noSnippet ? 'nosnippet' : null, maxZero ? 'max-snippet:0' : null].filter(Boolean);
      if (blocked.length > 0) {
        return fail(`${blocked.join(' + ')}：页面明确要求不展示摘要，AI Overviews / AI Mode 无法把这段正文作为输入（Google 官方说明：生成式 AI 的门槛是已索引且允许出 snippet）`);
      }
      const dataNoSnippet = primary.facts.dataNosnippetCount ?? 0;
      const coverage = primary.facts.dataNosnippetCoverage ?? 0;
      // Marking most of the body is a page-wide opt-out wearing a local tag, so
      // it is graded like nosnippet rather than as a note.
      if (coverage >= 0.5) {
        return fail(`正文约 ${Math.round(coverage * 100)}% 被 data-nosnippet 覆盖，相当于整页退出 AI 摘要；只对真正敏感的段落做局部标记`);
      }
      if (dataNoSnippet > 0) {
        return warn(`${dataNoSnippet} 处正文内容标了 data-nosnippet（约 ${Math.round(coverage * 100)}% 正文），这些段落不会被 AI 摘要引用；保护敏感段落是有意为之可以保留，但不要用它覆盖正文主体`);
      }
      return pass('没有 nosnippet / max-snippet:0 / data-nosnippet');
    },
  },
  {
    id: 'disc.canonical',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'metadata',
    dimension: 'discoverability',
    weight: 2,
    title: 'canonical 自指且为绝对地址',
    fix: '每个页面输出 <link rel="canonical" href="https://正式域名/该页路径">，与当前 URL 完全一致（含尾斜杠策略）。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      if (!primary.facts.canonical) return warn('入口页缺少 rel="canonical"；canonical 是合并重复 URL 的提示，不是硬性排名要求');
      if (trimSlash(primary.facts.canonical) === trimSlash(primary.url)) {
        return pass(`canonical 自指：${primary.facts.canonical}`);
      }
      return warn(`canonical 指向其它 URL：${primary.facts.canonical}`);
    },
  },
  {
    id: 'disc.internal-links',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'information-architecture',
    dimension: 'discoverability',
    weight: 3,
    title: '入口页内链充分',
    fix: '在入口页用真实 <a href> 链接导航到核心页面（≥5 个），避免只在 JavaScript 里跳转。',
    evaluate({ primary, pages }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const targets = uniqueBy(primary.facts.internalLinks, (link) => trimSlash(link.href));
      const crawled = pages.filter((page) => page.depth > 0 && page.facts).length;
      if (targets.length >= 5 && crawled >= 1) return pass(`入口页 ${targets.length} 个内链，已抓到 ${crawled} 个下级页面`);
      if (targets.length >= 3) return warn(`入口页仅 ${targets.length} 个内链，抓到 ${crawled} 个下级页面`);
      return fail(`入口页仅 ${targets.length} 个可用内链`);
    },
  },

  // ---------------------------------------------------------------- 可解析性
  {
    id: 'parse.title',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'metadata',
    dimension: 'parsability',
    weight: 3,
    title: '<title> 长度合适',
    fix: '为每个页面写唯一的 <title>，10–65 个字符，包含主题词与品牌名。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const { title, titleLength } = primary.facts;
      if (titleLength === 0) return fail('入口页缺少 <title>');
      if (titleLength >= 10 && titleLength <= 65) return pass(`“${title}”（${titleLength} 字）`);
      return warn(`“${title}”（${titleLength} 字，建议 10–65）`);
    },
  },
  {
    id: 'parse.meta-description',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'metadata',
    dimension: 'parsability',
    weight: 2,
    title: 'meta description 存在且合适',
    fix: '为每个页面输出 50–170 字的 <meta name="description">，概括该页回答的问题。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const description = primary.facts.description;
      const length = [...description].length;
      if (length === 0) return fail('入口页缺少 meta description');
      if (length >= 50 && length <= 170) return pass(`${length} 字`);
      return warn(`${length} 字，建议 50–170`);
    },
  },
  {
    id: 'parse.lang',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'metadata',
    dimension: 'parsability',
    weight: 1,
    title: '<html lang> 已声明',
    fix: '在 <html> 上声明 lang（如 lang="zh-CN"），便于检索与语言匹配。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      if (primary.facts.lang) return pass(`lang="${primary.facts.lang}"`);
      return fail('缺少 <html lang>');
    },
  },
  {
    id: 'parse.h1',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'page-structure',
    dimension: 'parsability',
    weight: 2,
    title: '唯一且非空的主标题',
    fix: '每页保留一个 <h1> 作为主标题，用 <h2>/<h3> 组织小节。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const headings = primary.facts.headings.filter((heading) => heading.level === 1 && heading.text.length >= 2);
      if (headings.length === 1) return pass(`“${headings[0].text}”`);
      if (headings.length === 0) return fail('入口页没有非空 <h1>');
      return warn(`入口页有 ${headings.length} 个 <h1>，建议只保留一个`);
    },
  },
  {
    id: 'parse.heading-order',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'page-structure',
    dimension: 'parsability',
    weight: 2,
    title: '标题层级连续',
    fix: '按 h1 → h2 → h3 顺序组织标题，不要从 h1 直接跳到 h4；每个小节都要有 h2。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const headings = primary.facts.headings;
      if (headings.length < 2) return fail(`入口页仅 ${headings.length} 个标题`);
      const levels = headings.map((heading) => heading.level);
      let skipped = null;
      for (let i = 1; i < levels.length; i += 1) {
        if (levels[i] - levels[i - 1] > 1) {
          skipped = `h${levels[i - 1]} → h${levels[i]}`;
          break;
        }
      }
      if (skipped) return warn(`标题层级跳级：${skipped}`);
      if (!headings.some((heading) => heading.level === 2)) return warn('缺少 <h2> 二级标题');
      return pass(`${headings.length} 个标题，层级连续`);
    },
  },
  {
    id: 'parse.semantics',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'page-structure',
    dimension: 'parsability',
    weight: 2,
    title: '语义化正文容器',
    fix: '用 <main> 包裹正文、<article> 包裹独立内容，替代无语义的 <div> 堆叠。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      if (primary.facts.hasMain && primary.facts.hasArticle) return pass('<main> 与 <article> 均存在');
      if (primary.facts.hasMain || primary.facts.hasArticle) return pass(primary.facts.hasMain ? '<main> 存在' : '<article> 存在');
      return warn('缺少 <main>/<article>；语义化 HTML 有助于可读性与无障碍，但 Google 明确表示不要求完美语义');
    },
  },
  {
    id: 'parse.raw-content',
    pillar: 'aeo',
    effort: 'architectural',
    rootCause: 'server-render',
    dimension: 'parsability',
    weight: 3,
    title: '无 JS 也能读到正文',
    fix: '服务端渲染或预渲染正文，保证不执行 JavaScript 的检索/引用管线也能读到 ≥600 字；Googlebot 能渲染 JS，但许多 AI 抓取器不能。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const length = primary.facts.contentLength ?? primary.facts.textLength;
      if (length >= 600) return pass(`原始 HTML 含 ${length} 字正文`);
      if (length >= 250) return warn(`原始 HTML 仅 ${length} 字正文`);
      return fail(`原始 HTML 仅 ${length} 字正文，内容依赖 JavaScript 渲染`);
    },
  },
  {
    id: 'parse.pages-with-content',
    pillar: 'aeo',
    effort: 'architectural',
    rootCause: 'server-render',
    dimension: 'parsability',
    weight: 2,
    title: '被抓取页面普遍含正文',
    fix: '确保列表页、详情页都在原始 HTML 中输出正文，而不是只输出加载骨架。',
    evaluate({ factsPages }) {
      if (factsPages.length === 0) return fail('未抓取到 HTML 页面');
      const substantial = factsPages.filter((page) => (page.facts.contentLength ?? page.facts.textLength) >= 600).length;
      const ratio = substantial / factsPages.length;
      const evidence = `${substantial}/${factsPages.length} 个页面原始 HTML ≥600 字`;
      if (ratio >= 0.6) return pass(evidence);
      if (ratio >= 0.3) return warn(evidence);
      return fail(evidence);
    },
  },
  {
    id: 'parse.duplicate-metadata',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'metadata',
    dimension: 'parsability',
    weight: 2,
    title: '页面标题/描述不重复',
    fix: '为每个页面写唯一的 <title> 与 meta description；重复元数据会让检索系统难以区分页面，也浪费抓取预算。',
    evaluate({ factsPages }) {
      if (factsPages.length < 2) return skip('只有一个页面，无法判断重复');
      const normalize = (value) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
      const duplicates = { titles: [], descriptions: [] };
      for (const key of ['title', 'description']) {
        const seen = new Map();
        for (const page of factsPages) {
          const value = normalize(page.facts[key]);
          if (!value) continue;
          if (seen.has(value)) duplicates[key === 'title' ? 'titles' : 'descriptions'].push(value);
          else seen.set(value, page.url);
        }
      }
      const count = duplicates.titles.length + duplicates.descriptions.length;
      const evidence = `${duplicates.titles.length} 个重复标题 / ${duplicates.descriptions.length} 个重复描述`;
      if (count === 0) return pass('已抓取页面的 title 与 description 均唯一');
      if (count === 1) return warn(evidence);
      return fail(evidence);
    },
  },
  {
    id: 'parse.image-alt',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'media',
    dimension: 'parsability',
    weight: 2,
    title: '图片 alt 覆盖',
    fix: '为所有内容图片补写描述性 alt；纯装饰图片使用 alt="" 并标记 role="presentation"。',
    evaluate({ factsPages }) {
      const stats = imageStats(factsPages);
      if (stats.total === 0) return skip('未使用图片');
      const ratio = stats.withAlt / stats.total;
      const evidence = `${stats.withAlt}/${stats.total} 张图片有 alt`;
      if (ratio >= 0.9) return pass(evidence);
      if (ratio >= 0.6) return warn(evidence);
      return fail(evidence);
    },
  },
  {
    id: 'parse.jsonld-syntax',
    pillar: 'aeo',
    effort: 'trivial',
    rootCause: 'structured-data',
    dimension: 'parsability',
    weight: 2,
    title: 'JSON-LD 语法有效',
    fix: '用 schema.org 词汇输出 application/ld+json，并在发布前用校验器检查括号与逗号。',
    evaluate({ factsPages }) {
      const blocks = jsonLdBlocks(factsPages);
      if (blocks.length === 0) return warn('页面未使用 JSON-LD；Google 的生成式 AI 功能不要求结构化数据，但它有助于富结果与实体消歧');
      const broken = blocks.filter((entry) => !entry.block.ok);
      if (broken.length === 0) return pass(`${blocks.length} 个 JSON-LD 块全部可解析`);
      if (broken.length === blocks.length) return fail(`${blocks.length} 个 JSON-LD 块全部解析失败`);
      return warn(`${broken.length}/${blocks.length} 个 JSON-LD 块解析失败`);
    },
  },
  {
    id: 'parse.link-text',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'information-architecture',
    dimension: 'parsability',
    weight: 1,
    title: '内链锚文本有描述性',
    fix: '把“点击这里/了解更多”改成能说明目标内容的锚文本，例如“GEO 评分方法”。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const links = uniqueBy(primary.facts.internalLinks, (link) => trimSlash(link.href));
      if (links.length === 0) return skip('入口页没有内链');
      const descriptive = links.filter((link) => {
        const text = link.text.trim().toLowerCase();
        return text.length >= 2 && !GENERIC_LINK_TEXT.has(text) && !/^https?:\/\//.test(text);
      }).length;
      const ratio = descriptive / links.length;
      const evidence = `${descriptive}/${links.length} 个内链锚文本有描述性`;
      if (ratio >= 0.7) return pass(evidence);
      if (ratio >= 0.4) return warn(evidence);
      return fail(evidence);
    },
  },

  // ---------------------------------------------------------------- 可引用性
  {
    id: 'cite.qa-structure',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'content-shape',
    dimension: 'citability',
    weight: 3,
    title: '问答结构',
    fix: '把用户真实提问写成 h2/h3，并用 FAQPage/HowTo 结构化数据标注问答对。',
    evaluate({ primary, factsPages }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const faq = factsPages.some((page) => page.facts.faqEntities.length > 0);
      const questions = primary.facts.questionHeadings.length;
      if (faq && questions >= 2) return pass(`FAQ/HowTo schema + ${questions} 个问句标题`);
      if (faq || questions >= 2) return warn(faq ? '有 FAQ schema，但问句标题不足 2 个' : `有 ${questions} 个问句标题，但缺少 FAQ schema（schema 可选）`);
      if (questions === 1) return warn('仅 1 个问句标题');
      return warn('没有问答结构；这是可读性建议，Google 不要求为 AI 拆分问答');
    },
  },
  {
    id: 'cite.summary',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'content-shape',
    dimension: 'citability',
    weight: 2,
    title: '摘要 / TL;DR 区块',
    fix: '在正文开头加一段 2–4 句的摘要（class="summary" 或 TL;DR），让引用者能直接取用。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      if (primary.facts.hasTldr || primary.facts.hasSummaryBlock) return pass('存在摘要区块');
      return warn('没有摘要或 TL;DR 区块；这是可读性建议，不是 Google 的排名要求');
    },
  },
  {
    id: 'cite.numeric-evidence',
    pillar: 'geo',
    effort: 'moderate',
    rootCause: 'content-shape',
    dimension: 'citability',
    weight: 3,
    title: '可验证的数字证据',
    fix: '补充带单位的具体数字（百分比、耗时、样本量、版本号、日期），避免只有形容词。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const count = primary.facts.numericFacts;
      if (count >= 5) return pass(`${count} 处带单位数字`);
      if (count >= 2) return warn(`仅 ${count} 处带单位数字`);
      return fail(`仅 ${count} 处带单位数字`);
    },
  },
  {
    id: 'cite.authority-sources',
    pillar: 'geo',
    effort: 'moderate',
    rootCause: 'content-shape',
    dimension: 'citability',
    weight: 2,
    title: '引用权威来源',
    fix: '在关键论断处链接一手来源（标准文档、官方文档、论文、政府/教育站点），并保持链接可访问。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const sources = uniqueBy(primary.facts.outboundAuthoritative, (link) => new URL(link.href).hostname);
      if (sources.length >= 2) return pass(`${sources.length} 个权威外链（${sources.map((link) => new URL(link.href).hostname).join(', ')}）`);
      if (sources.length === 1) return warn('仅 1 个权威外链');
      return fail('没有指向权威来源的外链');
    },
  },
  {
    id: 'cite.freshness',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'metadata',
    dimension: 'citability',
    weight: 3,
    title: '内容时效可判定',
    fix: '输出 datePublished/dateModified（JSON-LD 或 <time datetime>），并在正文中显示“最后更新日期”。',
    evaluate({ primary, nowMs }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const dates = parsedDates(primary.facts);
      if (dates.length === 0) return fail('未声明任何发布日期或更新日期');
      const newest = dates[0];
      const age = monthsAgo(newest.time, nowMs);
      const evidence = `最新日期 ${newest.value}（约 ${age} 个月前）`;
      if (age <= 18) return pass(evidence);
      if (age <= 36) return warn(evidence);
      return fail(evidence);
    },
  },
  {
    id: 'cite.author',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'metadata',
    dimension: 'citability',
    weight: 2,
    title: '作者署名可识别',
    fix: '在页面与 Article schema 中给出作者姓名、简介与主页；匿名内容很难被引用。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const names = [
        ...(primary.facts.authorNames ?? []),
        ...(primary.facts.metasAuthor ? [primary.facts.metasAuthor] : []),
        ...(primary.facts.bylines ?? []),
      ].filter(Boolean);
      if (names.length > 0) return pass(`作者线索：${names.slice(0, 3).join(' / ')}`);
      return fail('没有作者或署名信息');
    },
  },
  {
    id: 'cite.anchors',
    pillar: 'aeo',
    effort: 'trivial',
    rootCause: 'page-structure',
    dimension: 'citability',
    weight: 2,
    title: '章节可锚点引用',
    fix: '给每个 h2/h3 加语义化 id（如 id="geo-score"），方便引用到具体小节。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const headings = primary.facts.headings.filter((heading) => heading.level >= 2);
      if (headings.length < 3) return fail(`仅 ${headings.length} 个二级及以下标题`);
      const withId = headings.filter((heading) => heading.id).length;
      const ratio = withId / headings.length;
      const evidence = `入口页 ${withId}/${headings.length} 个章节标题有 id`;
      if (ratio >= 0.5) return pass(evidence);
      if (ratio >= 0.25) return warn(evidence);
      return fail(evidence);
    },
  },
  {
    id: 'cite.structure',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'content-shape',
    dimension: 'citability',
    weight: 3,
    title: '结构化排版与短段落',
    fix: '用表格、有序列表承载对比与步骤，段落控制在 120 词以内，便于模型截取。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const { tables, lists } = primary.facts.counts;
      const paragraphs = primary.facts.paragraphs;
      const avgWords = paragraphs.length > 0
        ? Math.round(paragraphs.reduce((sum, paragraph) => sum + paragraph.words, 0) / paragraphs.length)
        : 0;
      const structured = tables >= 1 || lists >= 2;
      const shortParagraphs = paragraphs.length > 0 && avgWords <= 120;
      const evidence = `${tables} 个表格 / ${lists} 个列表，平均段落 ${avgWords} 词`;
      if (structured && shortParagraphs) return pass(evidence);
      if (structured || shortParagraphs) return warn(evidence);
      return fail(evidence);
    },
  },
  {
    id: 'cite.snippet-ready',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'content-shape',
    dimension: 'citability',
    weight: 3,
    title: '小节答案可直接摘录',
    fix: '每个 h2 下紧跟 30–140 词的直接回答，再展开细节；避免先铺垫后给结论。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const count = primary.facts.snippetBlockCount;
      if (count >= 2) return pass(`${count} 个小节满足“标题 + 30–140 词答案”`);
      if (count === 1) return warn('仅 1 个小节满足自包含写法');
      return skip('没有“标题 + 直接答案”的小节；Google 明确表示不需要为 AI 切分内容，此项仅作可摘录性参考');
    },
  },

  // ---------------------------------------------------------------- 实体与信任
  {
    id: 'trust.https',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'transport',
    dimension: 'trust',
    weight: 3,
    title: '全站 HTTPS',
    fix: '启用 HTTPS，把 HTTP 301 到 HTTPS，并提交 HSTS。',
    evaluate({ scan }) {
      let protocol;
      try {
        protocol = new URL(scan.origin).protocol;
      } catch {
        protocol = '';
      }
      if (protocol === 'https:') return pass(scan.origin);
      return fail(`入口页为 ${protocol || '未知协议'}，未启用 HTTPS`);
    },
  },
  {
    id: 'trust.org-schema',
    pillar: 'aeo',
    effort: 'trivial',
    rootCause: 'structured-data',
    dimension: 'trust',
    weight: 3,
    title: '组织实体 schema',
    fix: '用 Organization/LocalBusiness JSON-LD 声明 name、url、logo、sameAs，帮助实体消歧与富结果；Google 表示生成式 AI 不要求特殊 schema。',
    evaluate({ factsPages }) {
      const entities = orgEntities(factsPages);
      if (entities.length === 0) return warn('没有 Organization/Person 结构化数据；这对富结果与实体消歧有用，但不是 AI 功能的前提');
      const complete = entities.find(({ entity }) => entity.name && (entity.url || entity.logo));
      if (complete) return pass(`实体：${complete.entity.name}`);
      return warn(`${entities.length} 个实体声明缺少 name/url/logo`);
    },
  },
  {
    id: 'trust.contact',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'site-identity',
    dimension: 'trust',
    weight: 2,
    title: '联系方式可找到',
    fix: '提供 /contact 页面、mailto: 或 schema contactPoint，并保持信息与实体注册一致。',
    evaluate({ pages, factsPages }) {
      const contactPage = linkMatching(pages.filter((page) => page.facts), /^\/(?:contact|contact-us|about\/contact|联系|联系我们)/i);
      const contactPoint = factsPages.some((page) => page.facts.orgEntities.some((entity) => entity.contactPoint));
      const direct = factsPages.some((page) => page.facts.contactLinks.length > 0);
      if (contactPage || contactPoint || direct) {
        const via = contactPage ? `contact 页面：${contactPage.link.href}` : contactPoint ? 'schema contactPoint' : 'mailto/tel 链接';
        return pass(via);
      }
      return fail('未找到 contact 页面、contactPoint 或 mailto/tel 链接');
    },
  },
  {
    id: 'trust.about',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'site-identity',
    dimension: 'trust',
    weight: 2,
    title: 'About 页面可核实身份',
    fix: '提供 /about 页面，写明团队、公司主体、所在地与联系方式。',
    evaluate({ pages }) {
      const match = linkMatching(pages.filter((page) => page.facts), /^\/(?:about|about-us|company|关于|关于我们)/i);
      if (!match) return fail('入口页没有 about 链接');
      const crawled = pages.find((page) => page.facts && trimSlash(page.url) === trimSlash(match.link.href))
        ?? pages.find((page) => page.facts && /^\/(?:about|about-us|company|关于|关于我们)/i.test(page.path));
      if (!crawled) return warn(`about 链接存在但未抓取：${match.link.href}`);
      const aboutLength = crawled.facts.contentLength ?? crawled.facts.textLength;
      if (aboutLength >= 300) return pass(`about 页 ${aboutLength} 字`);
      return warn(`about 页正文仅 ${aboutLength} 字`);
    },
  },
  {
    id: 'trust.security-headers',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'transport',
    dimension: 'trust',
    weight: 2,
    title: '基础安全响应头',
    fix: '至少配置 HSTS（HTTPS）、Content-Security-Policy、X-Content-Type-Options: nosniff、Referrer-Policy。',
    evaluate({ primary, scan }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const headers = primary.headers;
      const https = (() => {
        try {
          return new URL(scan.origin).protocol === 'https:';
        } catch {
          return false;
        }
      })();
      const present = [];
      if (https && headers['strict-transport-security']) present.push('HSTS');
      if (headers['content-security-policy']) present.push('CSP');
      if (/nosniff/i.test(headers['x-content-type-options'] ?? '')) present.push('X-Content-Type-Options');
      if (headers['referrer-policy']) present.push('Referrer-Policy');
      const evidence = present.length > 0 ? `已配置：${present.join(', ')}` : '四个基础安全头均缺失';
      if (present.length >= 2) return pass(evidence);
      if (present.length === 1) return warn(evidence);
      return fail(evidence);
    },
  },
  {
    id: 'trust.privacy',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'site-identity',
    dimension: 'trust',
    weight: 1,
    title: '隐私政策可达',
    fix: '添加隐私政策页面并从页脚链接，说明数据用途与联系方式。',
    evaluate({ pages, scan }) {
      const match = linkMatching(pages.filter((page) => page.facts), /\/(?:privacy|privacy-policy|legal\/privacy|隐私)/i);
      if (match) return pass(match.link.href);

      // A labelled footer link that goes nowhere is worse than no link: it
      // claims a policy exists. Distinguish the dead-link case from the case
      // where a policy page is simply absent. `links` is used rather than
      // `internalLinks` because `href="#"` is filtered out of the latter.
      const labelled = pages
        .filter((page) => page.facts)
        .flatMap((page) => page.facts.links)
        .find((link) => /privacy|隐私政策/i.test(link.text ?? ''));
      if (labelled) {
        if (labelled.hashOnly) {
          return fail(`有“${String(labelled.text).slice(0, 24)}”链接，但 href 是 #（死链接），点了不会打开任何页面`);
        }
        const target = pathnameOf(labelled.href) || '/';
        return fail(`有“${String(labelled.text).slice(0, 24)}”链接，但它指向 ${target}（不是独立的隐私政策页面）`);
      }
      return fail('没有隐私政策链接');
    },
  },
  {
    id: 'trust.sameas',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'site-identity',
    dimension: 'trust',
    weight: 2,
    title: '外部身份背书',
    fix: '在 Organization sameAs 或 <link rel="me"> 中列出官方 GitHub、LinkedIn、X、维基数据等主页。',
    evaluate({ factsPages }) {
      const sameAs = [...new Set(factsPages.flatMap((page) => page.facts.sameAs))];
      const relMe = [...new Set(factsPages.flatMap((page) => page.facts.relMe))];
      const total = sameAs.length + relMe.length;
      if (total >= 2) return pass(`${sameAs.length} 个 sameAs + ${relMe.length} 个 rel=me`);
      if (total === 1) return warn('仅 1 个外部身份链接');
      return fail('没有 sameAs 或 rel=me 外部身份链接');
    },
  },

  // ------------------------------------------------------------ 实体图（JSON-LD）
  {
    id: 'trust.entity-id-single',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'entity-graph',
    dimension: 'trust',
    weight: 2,
    title: '一个实体只有一个 canonical @id',
    fix: '同一个实体（Organization 或 Person）在全站只保留一个绝对 @id，例如 https://example.com/#organization；其他页面用 {"@id": "..."} 引用它，不要重新声明一个不同的 @id，否则搜索引擎会看到两个各自残缺的实体。',
    evaluate({ factsPages }) {
      const entities = declaredEntities(factsPages);
      if (entities.length === 0) return skip('没有 Organization/Person 实体声明');
      const byName = idsByEntityName(entities);
      if (byName.size === 0) return fail('实体声明没有绝对 @id，无法构成实体图');
      const split = [...byName.values()].filter((entry) => entry.ids.size > 1);
      if (split.length > 0) {
        return fail(split.map((entry) => `「${entry.name}」有 ${entry.ids.size} 个不同 @id：${[...entry.ids].join('、')}`).join('；'));
      }
      return pass(`${byName.size} 个实体各自只有一个 @id`);
    },
  },
  {
    id: 'trust.entity-type-clash',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'entity-graph',
    dimension: 'trust',
    weight: 2,
    title: '@id 不承载互斥的实体类型',
    fix: 'Organization 与 Person 必须使用不同 @id（如 #organization 与 #person）。公司和个人共用一个 @id，等于让搜索引擎把两个实体压成一个，创始人会从图谱里消失。',
    evaluate({ factsPages }) {
      const entities = declaredEntities(factsPages);
      const byId = kindsById(entities);
      if (byId.size === 0) return skip('没有带绝对 @id 的实体声明');
      const clash = [...byId].filter(([, kinds]) => kinds.size > 1);
      if (clash.length > 0) {
        return fail(clash.map(([id, kinds]) => `${id} 同时被声明为 ${[...kinds].join(' 与 ')}`).join('；'));
      }
      return pass(`${byId.size} 个 @id 各自只对应一种实体类型`);
    },
  },
  {
    id: 'trust.sameas-hygiene',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'entity-graph',
    dimension: 'trust',
    weight: 2,
    title: 'sameAs 只放实体档案',
    fix: 'sameAs 只列“就是你本人或本公司”的权威档案页（LinkedIn、GitHub 账号、X、Wikidata、Crunchbase…）。论文 DOI、PyPI/npm 包、GitHub 仓库是作品，应放到 ScholarlyArticle / SoftwareSourceCode / Dataset 节点，用 author 或 creator 指向实体的 @id。',
    evaluate({ factsPages }) {
      const urls = [...new Set(factsPages.flatMap((page) => page.facts.sameAs))];
      if (urls.length === 0) return skip('没有 sameAs 声明');
      const works = urls
        .map((url) => ({ url, ...classifySameAs(url) }))
        .filter((entry) => entry.kind === 'work');
      if (works.length > 0) {
        return fail(`${works.length} 个 sameAs 指向作品而不是实体：${works.map((entry) => `${entry.url}（${entry.label}）`).join('、')}`);
      }
      const profiles = urls.filter((url) => classifySameAs(url).kind === 'profile').length;
      return pass(`${urls.length} 个 sameAs 没有作品链接${profiles > 0 ? `，其中 ${profiles} 个是权威档案` : ''}`);
    },
  },
  {
    id: 'trust.entity-name-visible',
    pillar: 'geo',
    effort: 'moderate',
    rootCause: 'entity-graph',
    dimension: 'trust',
    weight: 1,
    title: '实体名称在页面上可见',
    fix: '让 JSON-LD 里的 name 与页面上展示的品牌名一致，并确保品牌名出现在 title、H1 或首段。最常见的原因是 schema 从别的站复制过来，声明了一个页面上根本不存在的实体名。',
    evaluate({ factsPages }) {
      const entities = declaredEntities(factsPages).filter((entry) => entry.name && entry.name.length > 1);
      if (entities.length === 0) return skip('没有带 name 的实体声明');
      const seen = new Set();
      const missing = [];
      for (const entry of entities) {
        const key = `${entry.name}|${entry.page.facts.url}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!nameVisibleOnPage(entry.name, entry.page)) missing.push({ name: entry.name, url: entry.page.facts.url });
      }
      if (missing.length === 0) return pass(`${seen.size} 处实体名都能在页面本文里找到`);
      return warn(`${missing.length} 处实体名在声明页上找不到：${missing.map((entry) => `「${entry.name}」（${entry.url}）`).join('、')}`);
    },
  },

  {
    id: 'trust.entity-id-resolves',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'entity-graph',
    dimension: 'trust',
    weight: 2,
    title: '内部 @id 引用都能解析到实体节点',
    fix: 'JSON-LD 里的 {"@id": "…"} 必须指向站点图谱里真实存在的节点。悬空的 publisher/founder 引用会让搜索引擎无法把作者、发布者、母公司关联到实体；要么声明该节点，要么改成内联对象。',
    evaluate({ factsPages }) {
      const refs = idReferences(factsPages);
      if (refs.length === 0) return skip('没有内部 @id 引用');
      const dangling = danglingIdReferences(factsPages);
      if (dangling.length > 0) {
        const list = [...new Set(dangling.map((ref) => `${ref.id}（${ref.key}）`))].slice(0, 4).join('、');
        return fail(`${dangling.length} 个 @id 引用找不到对应节点：${list}`);
      }
      return pass(`${refs.length} 个内部 @id 引用均可解析`);
    },
  },
  {
    id: 'seo.viewport',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'metadata',
    dimension: 'parsability',
    weight: 2,
    title: '移动端视口声明',
    fix: '在 <head> 输出 <meta name="viewport" content="width=device-width, initial-scale=1">；缺少它会让移动端按桌面宽度渲染。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const viewport = primary.facts.metaViewport ?? '';
      if (!viewport) return fail('缺少 meta viewport');
      if (/width\s*=\s*device-width/i.test(viewport)) return pass(viewport.slice(0, 80));
      return warn(`viewport 未使用 device-width：${viewport.slice(0, 80)}`);
    },
  },
  {
    id: 'seo.image-dimensions',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'media',
    dimension: 'parsability',
    weight: 2,
    title: '图片声明宽高',
    fix: '为 <img> 写上 width/height 或使用 aspect-ratio，避免加载时布局跳动（CLS）。',
    evaluate({ factsPages }) {
      const stats = imageStats(factsPages);
      if (stats.total === 0) return skip('未使用图片');
      let withDimensions = 0;
      for (const page of factsPages) {
        for (const image of page.facts.images) if (image.hasDimensions) withDimensions += 1;
      }
      const ratio = withDimensions / stats.total;
      const evidence = `${withDimensions}/${stats.total} 张图片声明了宽高（全部已抓取页面）`;
      if (ratio >= 0.8) return pass(evidence);
      if (ratio >= 0.4) return warn(evidence);
      return fail(evidence);
    },
  },
  {
    id: 'seo.image-lazy',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'media',
    dimension: 'parsability',
    weight: 1,
    title: '首屏外图片懒加载',
    fix: '给首屏以下的图片加 loading="lazy"，首屏图不要加，避免延迟最大内容渲染。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const images = primary.facts.images ?? [];
      if (images.length === 0) return skip('入口页没有图片');
      const lazy = images.filter((image) => image.lazy).length;
      if (lazy > 0) return pass(`${lazy}/${images.length} 张图片使用 loading="lazy"`);
      if (images.length <= 2) return skip(`入口页只有 ${images.length} 张图片，懒加载意义有限`);
      return warn(`${images.length} 张图片都没有 loading="lazy"`);
    },
  },
  {
    id: 'seo.url-structure',
    pillar: 'seo',
    effort: 'architectural',
    rootCause: 'information-architecture',
    dimension: 'discoverability',
    weight: 2,
    title: 'URL 结构可读',
    fix: '用短、含语义词的路径；避免大写、下划线、过长 query 串与深层嵌套（超过 4 层）。',
    evaluate({ pages }) {
      const html = pages.filter((page) => page.facts);
      if (html.length === 0) return fail('未抓取到 HTML 页面');
      const problems = [];
      for (const page of html) {
        const path = page.path ?? '/';
        const depth = path.split('/').filter(Boolean).length;
        if (depth > 4) problems.push(`${path}（${depth} 层）`);
        else if (/[A-Z]/.test(path)) problems.push(`${path}（含大写）`);
        else if (/_/.test(path)) problems.push(`${path}（含下划线）`);
        else if ((page.facts.url ?? '').length > 120) problems.push(`${path}（过长）`);
      }
      if (problems.length === 0) return pass(`${html.length} 个页面路径结构清晰`);
      if (problems.length <= Math.ceil(html.length / 2)) return warn(`${problems.length} 个页面路径可优化：${problems.slice(0, 3).join('、')}`);
      return fail(`${problems.length}/${html.length} 个页面路径可优化`);
    },
  },
  {
    id: 'seo.hreflang',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'internationalisation',
    dimension: 'discoverability',
    weight: 1,
    title: '多语言 hreflang',
    fix: '若站点有多个语言版本，用 <link rel="alternate" hreflang="..."> 标注互指；单语言站点可忽略。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      if (primary.facts.hreflangs.length > 0) {
        return pass(`${primary.facts.hreflangs.length} 个 hreflang：${primary.facts.hreflangs.slice(0, 5).join(', ')}`);
      }
      return skip('未声明 hreflang；单语言站点不需要');
    },
  },
  {
    id: 'aeo.answer-first',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'content-shape',
    dimension: 'citability',
    weight: 3,
    title: '正文开头给出直接答案',
    fix: '在第一个 h1 之后紧跟一段 2–4 句的直接回答，再展开解释；语音助手与摘要更依赖开头的自足段落。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const sections = primary.facts.sections ?? [];
      // Bylines and kickers are short paragraphs before the real answer; skip
      // them and judge the first substantial paragraph near the top instead.
      const candidates = sections
        .slice(0, 3)
        .flatMap((section) => section.paragraphs)
        .filter((text) => text.length > 0);
      const first = candidates.find((text) => text.length >= 25);
      if (!first) {
        const longest = candidates.sort((a, b) => b.length - a.length)[0] ?? '';
        return fail(`开头没有可作答案的段落（最长 ${longest.length} 字）`);
      }
      if (first.length >= 60) return pass(`开头段落 ${first.length} 字：${first.slice(0, 60)}…`);
      return warn(`开头段落仅 ${first.length} 字，建议扩成 2–4 句直接回答`);
    },
  },
  {
    id: 'aeo.question-density',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'content-shape',
    dimension: 'citability',
    weight: 2,
    title: '问句式标题覆盖',
    fix: '用用户真实的提问作为 h2/h3（“怎么…”“为什么…”“是否…”），一段回答一个问题。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const headings = primary.facts.headings.filter((heading) => heading.level >= 2);
      if (headings.length === 0) return fail('入口页没有二级标题');
      const questions = primary.facts.questionHeadings.length;
      const ratio = questions / headings.length;
      const evidence = `入口页 ${questions}/${headings.length} 个二级标题是问句`;
      if (questions >= 3 && ratio >= 0.25) return pass(evidence);
      if (questions >= 1) return warn(evidence);
      return fail(evidence);
    },
  },
  {
    id: 'aeo.definition-list',
    pillar: 'aeo',
    effort: 'moderate',
    rootCause: 'content-shape',
    dimension: 'citability',
    weight: 1,
    title: '术语与要点可抽取',
    fix: '用 <dl>/<table>/<ul> 承载定义、对比与步骤；纯段落堆叠不易被答案引擎抽成条目。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const { tables, lists, definitionLists } = primary.facts.counts;
      const total = tables + lists + definitionLists;
      if (total >= 3) return pass(`${tables} 表格 / ${lists} 列表 / ${definitionLists} 定义列表`);
      if (total >= 1) return warn(`仅 ${total} 处结构化列表或表格`);
      return fail('没有列表、表格或定义列表');
    },
  },

  {
    id: 'seo.schema-fields',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'structured-data',
    dimension: 'parsability',
    weight: 3,
    title: '结构化数据字段完整',
    fix: '按 schema.org 定义补齐必备属性：Article 要 headline/author/datePublished，Product 要 name 与 offers，Organization 要 name 与 url。',
    evaluate({ factsPages }) {
      const result = checkSchemaCompleteness(factsPages);
      if (result.summary.total === 0) return skip('页面没有带 @type 的结构化数据');
      const broken = result.entities.filter((entity) => entity.missingRequired.length > 0);
      if (broken.length === 0) {
        return pass(`${result.summary.total} 个实体必备字段齐全`);
      }
      const examples = broken.slice(0, 3).map((entity) => `${entity.type} 缺 ${entity.missingRequired.join('/')}`);
      const evidence = `${broken.length}/${result.summary.total} 个实体缺必备字段：${examples.join('；')}`;
      return broken.length === result.summary.total ? fail(evidence) : warn(evidence);
    },
  },
  {
    id: 'seo.schema-matches-page-type',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'structured-data',
    dimension: 'parsability',
    weight: 2,
    title: '页面类型与结构化数据匹配',
    fix: '内容页输出 Article/BlogPosting，商品页输出 Product，问答页输出 FAQPage；类型与内容不符会被忽略。',
    evaluate({ scan, factsPages }) {
      const signals = checkPageTypeSchema(scan, factsPages);
      if (signals.length === 0) return skip('未能从 URL 或内容推断页面类型');
      const missing = signals.filter((signal) => !signal.present);
      if (missing.length === 0) {
        return pass(signals.map((signal) => `${signal.pageType}✓`).join(' '));
      }
      // Inference, not proof: report as partial rather than a hard failure.
      return warn(`疑似 ${missing.map((signal) => signal.pageType).join('/')} 页缺少对应类型（${missing.map((signal) => signal.expected.join(' 或 ')).join('；')}）`);
    },
  },
  {
    id: 'geo.agent-tools',
    pillar: 'geo',
    effort: 'architectural',
    rootCause: 'agent-integration',
    dimension: 'manifest',
    weight: 2,
    title: '可选：WebMCP agent 工具声明',
    fix: '可选能力：若希望 agent 直接调用站内功能，给 <form> 加 toolname/tooldescription（W3C WebMCP 草案）；普通内容站不需要。',
    evaluate({ factsPages }) {
      const forms = factsPages.flatMap((page) => page.facts.webmcpForms ?? []);
      if (forms.length === 0) return skip('页面没有表单，也没有 WebMCP 声明；这是可选能力');
      const named = forms.filter((form) => form.toolname && form.tooldescription);
      if (named.length > 0 && named.length === forms.length) return pass(`${named.length} 个表单已声明 WebMCP 工具`);
      if (named.length > 0) return warn(`${forms.length} 个表单中 ${forms.length - named.length} 个缺少 toolname 或 tooldescription`);
      // Plain search/filter forms are not agent tools; absence is not a defect.
      return skip(`${forms.length} 个普通表单未声明 WebMCP；这是可选能力，内容站不需要`);
    },
  },

  // ---------------------------------------------------------------- 机器说明书
  {
    id: 'manifest.llms-txt',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'machine-manifest',
    dimension: 'manifest',
    weight: 2,
    title: 'llms.txt（可选，非 Google 必需）',
    fix: '可选：若需要服务非 Google 的 agent/工具，可发布 llms.txt（# 标题 + ## 分节 + Markdown 链接）。Google Search 明确不使用 llms.txt，不要把它当作 Google 排名手段。',
    evaluate({ scan }) {
      if (scan.llms.found && scan.llms.valid) return pass(`HTTP 200，${scan.llms.sectionCount} 个分节 / ${scan.llms.linkCount} 个链接`);
      if (scan.llms.found) return warn('llms.txt 存在但结构无效（缺少 # 标题或 Markdown 链接）');
      if (scan.llms.blockedByRobots) return skip('robots.txt 禁止 llms.txt；Google 不使用它，非 Google agent 是否可读取决于对方的策略');
      return skip('未提供 llms.txt；Google Search 不使用它，此检查仅在提供时评估');
    },
  },
  {
    id: 'manifest.llms-structure',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'machine-manifest',
    dimension: 'manifest',
    weight: 1,
    title: 'llms.txt 结构完整（可选）',
    fix: '若提供 llms.txt，至少包含 2 个 ## 分节和 3 个指向正文的 Markdown 链接。注意：Google Search 不使用该文件。',
    evaluate({ scan }) {
      if (!scan.llms.found) return skip('没有 llms.txt，结构无从评估');
      const { sectionCount, linkCount, contentType } = scan.llms;
      const h1Count = scan.llms.h1Count ?? 0;
      const byteSize = Number(scan.llms.byteSize);
      const issues = [];
      if (sectionCount < 2 || linkCount < 3) {
        issues.push(`只有 ${sectionCount} 个分节 / ${linkCount} 个链接（建议 2 个分节、3 个链接起）`);
      }
      // The proposal does not set a size budget; agents read the whole file in
      // one context pass, so an unfiltered sitemap dump is a defect in practice.
      if (Number.isFinite(byteSize) && byteSize > 15 * 1024) {
        const shown = scan.llms.truncated ? `≥${Math.round(byteSize / 1024)}` : `${Math.round(byteSize / 1024)}`;
        issues.push(`文件 ${shown} KB，超过 15 KB 的实用上限（多半是 sitemap 倾倒）`);
      }
      if (h1Count > 1) issues.push(`有 ${h1Count} 个一级标题（应只有一个）`);
      if (contentType && !/text\/(plain|markdown)/i.test(contentType)) issues.push(`Content-Type 是 ${contentType}，LLM 客户端期望 text/plain 或 text/markdown`);
      const sizeLabel = Number.isFinite(byteSize) ? `${Math.round(byteSize / 1024)} KB` : '大小未知';
      if (issues.length === 0) return pass(`${sectionCount} 个分节 / ${linkCount} 个链接 / ${sizeLabel}`);
      return warn(`llms.txt 结构问题：${issues.join('；')}`);
    },
  },
  {
    id: 'manifest.structured-breadth',
    pillar: 'geo',
    effort: 'moderate',
    rootCause: 'structured-data',
    dimension: 'manifest',
    weight: 2,
    title: 'schema.org 类型覆盖面（富结果）',
    fix: '按页面类型输出 schema（Organization/WebSite、Article、FAQPage、BreadcrumbList），用于富结果与实体消歧。Google 明确表示生成式 AI 不需要特殊 schema。',
    evaluate({ factsPages }) {
      const types = new Set(factsPages.flatMap((page) => page.facts.jsonLdTypes));
      if (types.size >= 3) return pass(`${types.size} 种类型：${[...types].slice(0, 6).join(', ')}`);
      if (types.size === 2) return warn(`仅 2 种类型：${[...types].join(', ')}`);
      if (types.size === 1) return warn(`仅 1 种类型：${[...types][0]}`);
      return skip('没有 schema.org 类型；结构化数据可选，不是 AI 功能的前提');
    },
  },
  {
    id: 'manifest.og-cards',
    pillar: 'seo',
    effort: 'trivial',
    rootCause: 'metadata',
    dimension: 'manifest',
    weight: 1,
    title: 'OpenGraph / 分享卡片',
    fix: '为每个页面输出 og:title、og:description、og:image（1200×630）与 og:url。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const meta = primary.facts.meta;
      const present = ['og:title', 'og:description', 'og:image'].filter((key) => meta[key]);
      if (present.length === 3) return pass('og:title / og:description / og:image 均存在');
      if (present.length > 0) return warn(`缺少 ${['og:title', 'og:description', 'og:image'].filter((key) => !meta[key]).join(', ')}`);
      return skip('没有 OpenGraph 标签；它影响社交分享预览，不影响 Google AI 可见性');
    },
  },
  {
    id: 'manifest.feed',
    pillar: 'seo',
    effort: 'moderate',
    rootCause: 'machine-manifest',
    dimension: 'manifest',
    weight: 1,
    title: '内容 feed（可选）',
    fix: '发布 RSS/Atom feed，并用 <link rel="alternate" type="application/rss+xml"> 暴露；它服务于订阅与分发，不是 Google AI 的要求。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const feed = primary.facts.alternateLinks.find((link) => ['application/rss+xml', 'application/atom+xml', 'application/feed+json'].includes(link.type)
        || /(?:^|\/)(?:feed|rss|atom)(?:\.xml)?$/i.test(link.href));
      if (feed) return pass(feed.href);
      return skip('没有可发现的 feed；这是分发渠道建议，不是 AI 可见性要求');
    },
  },
  {
    id: 'manifest.link-hints',
    pillar: 'geo',
    effort: 'moderate',
    rootCause: 'machine-manifest',
    dimension: 'manifest',
    weight: 1,
    title: 'HTTP Link / Markdown 入口提示（可选）',
    fix: '可选：在响应头加 Link: </llms.txt>; rel="llms"，或提供 text/markdown alternate。Google Search 不使用这些提示。',
    evaluate({ primary }) {
      if (!primary) return fail('未抓取到 HTML 入口页');
      const header = primary.headers.link ?? '';
      const markdown = primary.facts.alternateLinks.some((link) => link.type === 'text/markdown' || /\.md$/i.test(link.href));
      const llmsHeader = /rel\s*=\s*"?llms/i.test(header);
      if (llmsHeader || markdown) return pass(llmsHeader ? 'Link: rel="llms"' : 'Markdown alternate 链接');
      return skip('没有 rel="llms" 或 text/markdown 提示；Google Search 不使用它们');
    },
  },
  {
    id: 'manifest.entity-id',
    pillar: 'geo',
    effort: 'trivial',
    rootCause: 'structured-data',
    dimension: 'manifest',
    weight: 1,
    title: '实体 @id 稳定',
    fix: '给 Organization/WebSite 分配稳定的 @id（如 https://example.com/#organization），所有页面复用同一 @id。',
    evaluate({ factsPages }) {
      const entities = orgEntities(factsPages);
      if (entities.length === 0) return skip('没有实体声明；稳定 @id 仅在已有实体时评估');
      const withId = entities.find(({ entity }) => typeof entity['@id'] === 'string' && /^https?:\/\//i.test(entity['@id']));
      if (withId) return pass(withId.entity['@id']);
      return warn('实体缺少绝对 @id');
    },
  },
];