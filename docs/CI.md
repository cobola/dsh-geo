# 在 CI 里跑 GEO 体检

在相同工具版本、扫描配置、目标内容和参考时间下，CI 与本地/agent 得到可复现结果。它适合做两件事：

1. **不倒退**：PR 里跑一次，低于阈值直接失败；
2. **验证修复**：用固定的 `--now` 对比改动前后的分数，把变化归因到代码。

该包已发布到 npm，可直接作为开发依赖安装。

## 方式 A：从 npm 安装（推荐）

```sh
npm install --save-dev @cobola/dsh-geo
npx dsh-geo --version
```

## 方式 B：在 CI 里 checkout 工具仓库

```yaml
name: GEO audit

on:
  pull_request:
  workflow_dispatch:

jobs:
  geo:
    runs-on: ubuntu-latest
    env:
      SITE: https://journal123.com
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Checkout dsh-geo
        uses: actions/checkout@v4
        with:
          repository: <your-org>/dsh-geo
          path: .dsh-geo-tool

      - name: Install tool
        run: npm --prefix .dsh-geo-tool ci

      - name: Audit site
        run: |
          node .dsh-geo-tool/bin/dsh-geo.js scan "$SITE" \
            --save \
            --now <REFERENCE_TIME> # 固定一个基线时间，复扫时沿用同一值 \
            --fail-under 80

      - name: Upload report
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: geo-report
          path: .dsh-geo/

      - name: Job summary
        if: always()
        run: cat .dsh-geo/report.md >> "$GITHUB_STEP_SUMMARY"
```

### 保留基线，才能看 diff

`--save` 每次都会把结果写进 `.dsh-geo/latest.json` 并和**上一次**对比。CI 的 runner 是无状态的，所以要让 diff 有意义，选一种基线策略：

- **提交基线**：把 `.dsh-geo/latest.json` 提交进站点仓库（只提交这一个文件，`history/` 不提交），每次体检的 diff 就对照仓库里的基线；需要更新基线时单独开 PR。
- **缓存**：用 `actions/cache` 缓存 `.dsh-geo/`，key 用分支名。缓存可能被淘汰，适合“看趋势”而不是“卡阈值”。
- **构建产物**：上一次 workflow 的报告作为 artifact 下载回来，再 `dsh-geo diff`。

只提交 `latest.json` 的写法：

```yaml
      - name: Use committed baseline
        run: |
          mkdir -p .dsh-geo
          if [ -f geo-baseline.json ]; then cp geo-baseline.json .dsh-geo/latest.json; fi
```

## 阈值与退出码

| 退出码 | 含义 |
|---|---|
| 0 | 扫描完成且分数达标（或未设 `--fail-under`） |
| 1 | 扫描/运行错误 |
| 2 | 用法错误 |
| 3 | 分数低于 `--fail-under` |

建议先观察一段时间再设阈值：`--fail-under 80` 对 `good-static` 这种满分站点有意义，对刚起步的站点会一直红。更稳妥的做法是**只卡回归**：把基线存下来，用 `diff` 的输出判断 `regressed` 是否为空。

## 可复现的 `--now`

`--now` 只影响“内容时效”检查。CI 里固定它有两个好处：

- 同一提交重复跑，产物逐字节一致，适合缓存和 diff；
- 比较两次提交时，分数变化不会混入“时间过去了几个月”。

固定值不需要是今天；它代表“这次体检把哪一天当作参考时间”。

## 安全与数据

- 扫描只写 `.dsh-geo/`，不会碰站点仓库的其它文件；`--dir` 也只能指向 `.dsh-geo/` 内部。
- 默认遵守 robots.txt、拒绝私网/元数据地址、限速限体积；CI 里不要用 `--no-robots` 或 `--allow-private` 去扫不属于你的站点。
- 报告包含页面正文摘录（`latest.json` 的 `scan.pages[].facts.text`）。如果站点有未公开内容，上传 artifact 前先确认权限。

## 定时体检

不需要额外服务：用 GitHub Actions 的 `schedule` 每天跑一次，结果作为 artifact 或写入一个单独的报告仓库即可。

```yaml
on:
  schedule:
    - cron: '17 2 * * 1'
  workflow_dispatch:
```

## 内置的 composite action

本仓库自带一个 action（[action.yml](../action.yml)），不需要在站点仓库里写安装脚本：

```yaml
- uses: actions/checkout@v4
- uses: cobola/dsh-geo@v0.11.0
  with:
    url: https://journal123.com
    baseline: geo-baseline.json
    fail-on-regression: true
    fail-under: 60
    now: 2026-11-29T00:00:00Z
```

它输出 `total`、`grade`，并把 Markdown 摘要写入 job summary、上传报告 artifact。

## 基线的正确用法

1. 先用手动触发的 baseline workflow（[examples/geo-baseline.yml](../examples/geo-baseline.yml)）生成 `geo-baseline.json`；
2. 下载 artifact，把它提交进仓库；
3. PR workflow 引用这个文件做对比。

工具只在**没有提供基线**时才写新基线；已有文件不会被本次运行覆盖，避免悄悄改掉被审阅过的门禁。

## 阈值的含义

`--fail-under` 与 `--fail-on-regression` 衡量的是结构指标：

- 分数下降、规则回归 → 说明结构退化了；
- 它们**不**衡量排名、流量或 AI 引用。

如果团队只想要回归门禁、不想卡绝对分数，把 `fail-under` 留空，只开 `fail-on-regression`。
