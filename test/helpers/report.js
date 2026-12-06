/** Synthetic score reports and scan stubs for storage/report tests. */

export function makeFinding(id, dimension, status, weight = 3, title = id) {
  return {
    id,
    dimension,
    weight,
    title,
    status,
    evidence: `${id} evidence`,
    fix: `${id} fix guidance`,
    action: `${id} fix guidance`,
  };
}

export function makeReport(overrides = {}) {
  const findings = overrides.findings ?? [
    makeFinding('disc.robots-present', 'discoverability', 'pass'),
    makeFinding('disc.sitemap-present', 'discoverability', 'fail'),
    makeFinding('parse.raw-content', 'parsability', 'warn'),
    makeFinding('cite.summary', 'citability', 'fail'),
    makeFinding('trust.https', 'trust', 'pass'),
    makeFinding('manifest.llms-txt', 'manifest', 'fail'),
  ];
  const dimensions = [
    { id: 'discoverability', title: 'Discoverability', weight: 25 },
    { id: 'parsability', title: 'Parsability', weight: 20 },
    { id: 'citability', title: 'Citability', weight: 25 },
    { id: 'trust', title: 'Entity and trust', weight: 15 },
    { id: 'manifest', title: 'Machine manifest', weight: 15 },
  ].map((dimension) => {
    const own = findings.filter((finding) => finding.dimension === dimension.id);
    const applicable = own.reduce((sum, finding) => sum + finding.weight, 0);
    const earned = own.reduce((sum, finding) => sum + finding.weight * (finding.status === 'pass' ? 1 : finding.status === 'warn' ? 0.5 : 0), 0);
    return {
      ...dimension,
      // The scored weight behind the percentage; `actionImpact` divides by it.
      applicableWeight: applicable,
      score: applicable > 0 ? Math.round((earned / applicable) * 1000) / 10 : 0,
      counts: {
        pass: own.filter((finding) => finding.status === 'pass').length,
        warn: own.filter((finding) => finding.status === 'warn').length,
        fail: own.filter((finding) => finding.status === 'fail').length,
        skip: own.filter((finding) => finding.status === 'skip').length,
      },
    };
  });
  const total = overrides.total ?? Math.round(dimensions.reduce((sum, dimension) => sum + dimension.score * dimension.weight, 0) / 100 * 10) / 10;
  return {
    version: 'score@1',
    rubricVersion: 'geo-rubric@1',
    scannedAt: overrides.scannedAt ?? '2026-06-15T00:00:00.000Z',
    startUrl: overrides.startUrl ?? 'https://example.test/',
    origin: overrides.origin ?? 'https://example.test',
    total,
    grade: 'C',
    gradeLabel: 'Needs work',
    dimensions,
    counts: {
      pass: findings.filter((finding) => finding.status === 'pass').length,
      warn: findings.filter((finding) => finding.status === 'warn').length,
      fail: findings.filter((finding) => finding.status === 'fail').length,
      skip: findings.filter((finding) => finding.status === 'skip').length,
    },
    findings,
    actions: findings
      .filter((finding) => finding.status !== 'pass' && finding.status !== 'skip')
      .map((finding) => ({
        ruleId: finding.id,
        dimension: finding.dimension,
        dimensionTitle: dimensions.find((dimension) => dimension.id === finding.dimension)?.title ?? finding.dimension,
        title: finding.title,
        status: finding.status,
        weight: finding.weight,
        evidence: finding.evidence,
        fix: finding.fix,
        impact: finding.weight * 25,
      })),
    blockedByRobots: false,
    stats: { requested: 4, bytes: 1000, pages: 1 },
    ...overrides,
  };
}

export function makeScan(overrides = {}) {
  return {
    version: 'scan@1',
    scannedAt: overrides.scannedAt ?? '2026-06-15T00:00:00.000Z',
    startUrl: overrides.startUrl ?? 'https://example.test/',
    origin: overrides.origin ?? 'https://example.test',
    blockedByRobots: false,
    pages: [],
    errors: [],
    stats: { requested: 4, bytes: 1000, pages: 1 },
    robots: { found: true, status: 200 },
    sitemap: { valid: false, urlCount: 0 },
    llms: { found: false, valid: false },
    ...overrides,
  };
}