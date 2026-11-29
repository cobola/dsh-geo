# 用 MCP 客户端调用 dsh-geo

`dsh-geo` 自带一个 stdio MCP server，Cursor、Claude Code 等支持 MCP 的客户端可以直接调用它的工具。

## 为什么不用官方 SDK

MCP 的 stdio 传输就是 stdin/stdout 上的换行分隔 JSON-RPC 2.0。官方 `@modelcontextprotocol/sdk` 约 6 MB，还带 express、hono、ajv 等依赖。这个项目的原则是最小依赖、每一行可审计，所以 server 是手写的（[lib/mcp.js](../lib/mcp.js)），零新增依赖。

## 注册

```json
{
  "mcpServers": {
    "dsh-geo": {
      "command": "npx",
      "args": ["-y", "@cobola/dsh-geo", "mcp"]
    }
  }
}
```

或全局安装后用二进制：

```sh
npm install -g @cobola/dsh-geo
dsh-geo-mcp
```

报告写入**启动目录**下的 `.dsh-geo/`，所以请在你要体检的工作区里启动客户端。

## 提供的工具

| 工具 | 作用 |
|---|---|
| `geo_scan` | 审计一个站点，返回分数、五维、平台参考分与优先修复 |
| `geo_fix_plan` | 把最近一次审计变成有序修复清单，写入 `.dsh-geo/` |
| `geo_history` | 列出本工作区最近的审计记录 |

`geo_scan` 默认落盘（`save: false` 可关），因为客户端下一步通常就是 `geo_fix_plan`，它需要读持久化的报告。

## 协议行为

- init、`tools/list`、`tools/call`、`ping` 全部实现；
- 通知（无 `id`）永不回应；
- 未知方法返回 `-32601`，参数错误返回 `-32602`；
- **工具执行失败是一个 `isError: true` 的结果，不是协议错误**——模型需要读到失败原因再决定下一步；
- stdout 只走协议消息，日志全部走 stderr。

## 安全边界

MCP server 沿用引擎的默认策略：

- 只允许公网 http(s)；
- 拒绝回环、私网、CGNAT、NAT64/6to4/Teredo 与云元数据地址；
- 默认遵守 robots.txt；
- 限额 6 页 / 1.5 MB / 10 秒 / 同主机 250 ms。

`allowPrivate` 与 `insecureTls` 只存在于测试上下文，stdio server 不会开启它们——外部 MCP 客户端无法借此访问你的内网。

## 它不做什么

- 不测排名、流量或 AI 引用；
- 不修改被审计的站点；
- 不执行 JavaScript；
- 不保证任何平台会引用你的页面。

平台分（Bing、百度、OpenAI、Perplexity）单独展示，且每个 profile 都写明该平台哪些规则没有公开。
