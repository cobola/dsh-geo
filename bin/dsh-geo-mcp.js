#!/usr/bin/env node
/**
 * MCP server entry point.
 *
 * Register it with any MCP client (Cursor, Claude Code, …):
 *
 *   { "command": "npx", "args": ["-y", "@cobola/dsh-geo", "mcp"] }
 *
 * Reports are written to `<cwd>/.dsh-geo/`, so run the client in the workspace
 * you want audited.
 */
import path from 'node:path';

import { serve } from '../lib/mcp.js';

const log = (text) => process.stderr.write(`${text}\n`);

serve({
  input: process.stdin,
  output: process.stdout,
  cwd: process.cwd(),
  log,
}).then(
  () => { process.exitCode = 0; },
  (error) => {
    log(`dsh-geo mcp: ${error && error.message ? error.message : String(error)}`);
    process.exitCode = 1;
  },
);

log(`dsh-geo mcp: serving stdio in ${path.resolve(process.cwd())}`);
