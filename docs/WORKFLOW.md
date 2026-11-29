# 一次完整的「改 → 扫 → 验证」

这份文档跟的是一个真实循环：发现问题、改代码、证明改对了。全程不改站点以外的任何东西。

## 1. 先问一句，拿到基线

在网站项目里：

```text
我这个站的 GEO 得分怎么样？
```

工具从项目里找出站点（Nginx `server_name`、`CNAME`、或 `package.json` 的 `dshGeo.site`），扫描后得到：

```text
GEO score: 79.1/100 (B 可用) — https://example.com/
6 page(s), 36 pass / 9 partial / 5 fail / 6 n/a
Saved: .dsh-geo/latest.json
```

**把这次结果当作基线。** 之后所有对比都以它为准。

## 2. 看清单，不是看列表

```sh
dsh-geo fix-plan
```

输出里有「按根因分组」一节：

```text
| 根因                     | 条目 | 内聚成本     |
|--------------------------|------|--------------|
| 内容形态（问答、摘要…）    | 6    | 改模板或内容 |
| 标题、描述与日期等元数据   | 2    | 改几行       |
| 服务端渲染（正文是否直出） | 2    | 动架构       |
```

同一组里的失败通常一次改动就能一起解决。先做「改几行」的组，再动「动架构」的。

## 3. 挑一条改，只改一条

例子：`cite.freshness` 判失败，证据是「未声明任何发布日期或更新日期」。

改法在清单里写着：输出 `datePublished`/`dateModified`，并在正文显示「最后更新日期」。

在模板里加：

```html
<time datetime="2026-11-30">最后更新：2026 年 11 月 30 日</time>
```

**只改这一处**，其他不动。这样复扫时能明确知道是这一处造成了变化。

## 4. 用同一个参考时间复扫

```sh
dsh-geo scan https://example.com --now 2026-11-30T00:00:00Z --save
```

`--now` 必须和上次一致。否则「内容新鲜度」这类检查会因为时间流逝而变化，你就分不清是代码改了还是时间过了。

结果里的对比：

```text
对照上次 2026-11-30T00:00:00.000Z：79.1 → 81.4（+2.3）
```

## 5. 看 diff 确认改对了

```sh
dsh-geo diff .dsh-geo/history/<上次>.json .dsh-geo/latest.json
```

```text
已修复 1 项：cite.freshness
回归 0 项
仍未通过 13 项
```

**回归 0 才是真的改对了。** 有时候修好一条会碰坏另一条（比如加了 `<time>` 但打乱了标题层级），diff 会直接指出来。

## 6. 把这件事挂进门禁

一次性配好，之后每次 PR 自动跑：

```yaml
- uses: actions/checkout@v4
- uses: cobola/dsh-geo@v0.14.0
  with:
    url: https://example.com
    baseline: geo-baseline.json
    fail-on-regression: true
    now: 2026-11-30T00:00:00Z
```

基线文件由 `dsh-geo ci --write-baseline geo-baseline.json` 生成一次，提交进仓库。之后任何让分数下降或规则回归的 PR 都会失败。

## 常见误判

| 现象 | 原因 |
|---|---|
| 分数变了但没改代码 | `--now` 不一致，或站点内容自己在变 |
| 修好了但 diff 说回归 | 改动影响了另一条规则，看 diff 里的 `regressed` 列表 |
| 本地跑和 CI 跑不一致 | 抓取页数、robots 策略或超时配置不同 |
| 平台分变了但 Core 没变 | 平台 profile 独立计分，不影响 Core 总分 |

## 边界

- 工具**不修改站点**。改代码是你的工作，它只负责判断和验证；
- 分数衡量结构 readiness，**不是排名或 AI 引用结果**；
- 修复清单里的「改动成本」是工程判断，不参与评分，只决定顺序。
