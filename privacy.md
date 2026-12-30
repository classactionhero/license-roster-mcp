# Privacy — License Roster Monitoring MCP

Last updated December 28, 2026.

Operated by Class Action Hero. Contact: classactionherohq@proton.me
MCP endpoint: https://license-roster-mcp.jzeichner.workers.dev/mcp
Registry name: app.classactionhero/license-roster

## Cookies

**This server sets no cookies.** Cloudflare, which hosts the
server, may set cookies under its own policy.

## What the server receives when you call it

- **Tool-call arguments**: board codes, license numbers, names, and
  rosters of up to 50 members per roster_check call. Names and
  license numbers you send are forwarded to the board's Socrata
  open-data endpoint as the query, because the server queries the
  board datasets live and holds no local copy. Roster contents are
  processed in the request to produce the verdict table.
- **Tool-call metadata**: per-tool and per-day call counts in
  aggregate (fleet ToolStats store, operator-only).
- **API key identifier, if you use a key.** Anonymous callers are
  limited to 25 tool calls per day per IP address. A free fleet API
  key raises the limit to 1,000 per day; keyed callers are counted
  by a SHA-256 hash prefix of the key. The raw key is never stored
  or logged by this server. Keys are issued at
  https://classactionhero.app/api/ .

## What the server does not do

No sale of data. No advertising or third-party trackers. Every
verdict payload carries the notice: "License monitoring for
existing rosters. Not a consumer report and not for hiring, firing,
or eligibility decisions." License records are public board
records; the server does not add information about license holders
beyond what the boards publish. Where a board publishes no
discipline field (TX, CT), the server says so and never implies a
clean record.

## Retention

Aggregate per-tool, per-day counts, and per-key-hash daily limit
counters. Roster contents are processed at call time against the
live board datasets. Deletion or correction requests:
classactionherohq@proton.me. Corrections to license records belong
to the publishing board.

## What this server's tools access

check_license, roster_check (up to 50 members), expiring_soon,
discipline_search, board_coverage, and the WRF v1 watchlist tools
add_to_roster and check_roster (fleet_ref validation and verdicts;
refs belonging to sibling fleet servers are reported as FOREIGN_REF
with the owner named, never dropped).

## Data sources

State board open data via Socrata, queried live at call time:
Texas TDLR (data.texas.gov 7358-krk7), Colorado DORA
(data.colorado.gov 7s5z-vewr, the only one of the three publishing
discipline fields), Connecticut eLicense (data.ct.gov ngch-56tr).
About 5.33 million rows across the three datasets at the
2026-12-28 probe.
