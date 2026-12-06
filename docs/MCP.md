# Calling dsh-geo from an MCP client

`dsh-geo` ships a stdio MCP server, so MCP-capable clients such as Cursor and Claude Code can call its tools directly.

## Why not use the official SDK

The MCP stdio transport is newline-delimited JSON-RPC 2.0 over stdin/stdout. The official `@modelcontextprotocol/sdk` is about 6 MB and also pulls in dependencies such as express, hono and ajv. This project keeps dependencies minimal and every line auditable, so the server is hand-written ([lib/mcp.js](../lib/mcp.js)), with zero new dependencies.

## Registration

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

Or install globally and use the binary:

```sh
npm install -g @cobola/dsh-geo
dsh-geo-mcp
```

Reports are written to `.dsh-geo/` under the **startup directory**, so start the client inside the workspace you want to audit.

## Tools provided

| Tool | Purpose |
|---|---|
| `geo_scan` | Audit a site and return the score, the five dimensions, platform reference scores and fix-first items |
| `geo_fix_plan` | Turn the most recent audit into an ordered repair list and write it to `.dsh-geo/` |
| `geo_generate_llms` | Extract an `llms.txt` from pages that were actually crawled |
| `geo_generate_faq` | Extract FAQ JSON-LD from real question headings and their answers |
| `geo_history` | List the most recent audit records in this workspace |

`geo_scan` saves to disk by default (`save: false` turns this off), because the client's next step is usually `geo_fix_plan`, which needs to read the persisted report.

## Protocol behaviour

- init, `tools/list`, `tools/call` and `ping` are all implemented;
- notifications (no `id`) are never answered;
- an unknown method returns `-32601`, bad parameters return `-32602`;
- **a tool execution failure is a result with `isError: true`, not a protocol error** — the model needs to read the failure reason before deciding what to do next;
- stdout carries protocol messages only; all logs go to stderr.

## Security boundaries

The MCP server follows the engine's default policy:

- public http(s) only;
- loopback, private networks, CGNAT, NAT64/6to4/Teredo and cloud metadata addresses are refused;
- robots.txt is honoured by default;
- limits: 6 pages / 1.5 MB / 10 seconds / 250 ms per host.

`allowPrivate` and `insecureTls` are available in tests only; the stdio server never enables them — an external MCP client cannot use them to reach your internal network.

## What it does not do

- It does not measure rankings, traffic or AI citations;
- It does not modify the site being audited;
- It does not execute JavaScript;
- It does not guarantee that any platform will cite your pages.

Platform scores (Bing, Baidu, OpenAI, Perplexity) are shown separately, and each profile states in its limitation what that platform has not published.
