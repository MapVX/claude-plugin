# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue or pull request: open **Security →
Report a vulnerability** on this repository's GitHub page. If that option is not there, write to
MapVX through https://mapvx.com and ask for a private channel, without the details. We answer within
five working days and tell you what we will do and when.

Include what you found, how to reproduce it, and the plugin version (`/plugin` in Claude Code, or
`version` in `plugin/.claude-plugin/plugin.json`). Do not send api keys, tokens, passwords or the
viewer's address with its `#k=…` launch key, and do not use another person's or another company's
MapVX data to show a problem.

## Supported versions

Only the latest release gets fixes. Update with:

```bash
claude plugin marketplace update mapvx
claude plugin update mapvx@mapvx
```

## Scope

In scope: what this repository ships in `plugin/`, that is, the local viewer server (`server/`,
built to `plugin/dist/server.mjs`), the viewer page (`plugin/viewer/`), the chat widgets
(`widget*/`), and the skills, agent, hook and rules.

Out of scope here, though still welcome through the same channel: the MapVX platform the plugin
talks to (the MapVX API, the MapVX portal and its agent connector at
`https://api-portal.mapvx.app/mcp`) and the `@mapvx/web-js` SDK. Claude Code itself is Anthropic's:
report its problems to Anthropic.

## How the viewer is protected

The README's "What protects the viewer" section describes the local server's guards: it listens on
loopback only, checks `Host`, `Origin` and `Sec-Fetch-Site`, requires the per-launch key for its
private routes, and serves the page with a strict content security policy.
