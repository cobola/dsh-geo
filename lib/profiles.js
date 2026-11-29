/**
 * Platform evidence registry. Profiles are metadata and source boundaries, not
 * extra score weight. A profile may later add platform-specific checks without
 * contaminating the Core score.
 */
export const PLATFORM_PROFILES = Object.freeze({
  core: Object.freeze({
    id: 'core', title: '跨平台基础', maturity: 'implemented',
    sources: [],
    scope: 'crawlability, indexability, page structure, duplicate URLs, entity clarity',
  }),
  google: Object.freeze({
    id: 'google', title: 'Google Search / AI features', maturity: 'implemented',
    sources: ['https://developers.google.com/search/docs/fundamentals/ai-optimization-guide'],
    scope: 'Googlebot access, Search technical requirements, people-first content, Google-specific controls',
  }),
  bing: Object.freeze({
    id: 'bing', title: 'Bing / Copilot', maturity: 'source-mapped',
    sources: [
      'https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a',
      'https://www.bing.com/webmasters/help/robots-meta-tags-and-attributes-that-bing-supports-5198d240',
      'https://www.bing.com/indexnow',
    ],
    scope: 'Bingbot, Copilot grounding, data-nosnippet, AI controls, IndexNow',
  }),
  baidu: Object.freeze({
    id: 'baidu', title: '百度搜索', maturity: 'source-mapped',
    sources: [
      'https://ziyuan.baidu.com/college/articleinfo?id=193undefinedpage%3D1&page=6',
      'https://ziyuan.baidu.com/college/courseinfo?id=1399',
    ],
    scope: 'Baiduspider, 百度搜索资源平台, sitemap/submission, Chinese search crawlability',
    limitation: '百度 AI 引用选择标准没有完整公开；不把推测当作规则。',
  }),
  openai: Object.freeze({
    id: 'openai', title: 'OpenAI Search', maturity: 'source-mapped',
    sources: ['https://developers.openai.com/api/docs/bots'],
    scope: 'OAI-SearchBot vs GPTBot access controls',
    limitation: '不推导未公开的 ChatGPT 引用排序公式。',
  }),
  perplexity: Object.freeze({
    id: 'perplexity', title: 'Perplexity', maturity: 'source-mapped',
    sources: ['https://docs.perplexity.ai/docs/resources/perplexity-crawlers'],
    scope: 'Perplexity crawler identity, robots and fetchability',
    limitation: '不推导未公开的引用排序公式。',
  }),
});

export function listProfiles() {
  return Object.values(PLATFORM_PROFILES).map((profile) => ({
    id: profile.id,
    title: profile.title,
    maturity: profile.maturity,
    scope: profile.scope,
    sources: [...profile.sources],
    ...(profile.limitation ? { limitation: profile.limitation } : {}),
  }));
}

export function profileById(id) {
  return PLATFORM_PROFILES[id] ?? null;
}
