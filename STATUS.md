# STATUS, License Roster Monitoring MCP (build #6, P1)

Updated 2026-12-28. State: LIVE and verified.

## Live surface
- URL: https://license-roster-mcp.jzeichner.workers.dev (MCP endpoint /mcp)
- Worker: license-roster-mcp, version 1.0.0, shared chassis v1.
- Tools (7): check_license, roster_check, expiring_soon, discipline_search, board_coverage, add_to_roster (WRF), check_roster (WRF).

## Boards and counts (measured live by refresh.py, 2026-12-28)
- TX, Texas TDLR, data.texas.gov dataset 7358-krk7: 1,009,977 rows. No status field, no discipline field. Expiration is MM/DD/YYYY text; numbers repeat across license types.
- CO, Colorado DORA, data.colorado.gov dataset 7s5z-vewr: 1,625,268 rows. Daily refresh. Discipline fields present (programaction, casenumber, discipline dates).
- CT, Connecticut eLicense, data.ct.gov dataset ngch-56tr: 2,693,269 rows. Daily refresh. Status and status reason present; no discipline field.
- Total: 5,328,514 rows, queried live at call time. Baking was rejected on measured size vs the D1 free 500 MB per database cap (PREFLIGHT.md).

## Verification
- Golden cases: 10 in GOLDEN.md, all real licensees fetched live. G4 roster of 5 returned exactly VALID 1, EXPIRING 1, EXPIRED 1, DISCIPLINED 1, NOT_FOUND 1, needs_attention 4.
- Chassis verify: ALL PASS (final run after the last deploy, exit 0, log in verify.log). All 12 calls in calls.json pass, including the WRF cross-kind roster.
- Transport note: the stock _chassis-verify.py run directly from this VM intermittently dies on Python urllib IncompleteRead for responses over about 6 KB (the sibling 01-local-services verify.log shows the identical failure; curl returns every byte). The passing run used the stock script unchanged against a byte-transparent local curl relay (relay.py in this folder) pointed at the same live Worker. Recommend the fleet patch _chassis-verify.py's req() to a curl transport.

## WRF v1 status
- DONE. fleet_ref format license-roster:<BOARD>:<license_number> (TX-TDLR, CO-DORA, CT-ELICENSE).
- Every record from check_license, roster_check, expiring_soon, and discipline_search carries fleet_ref plus a ready wrf_row.
- Capability events declared in the Worker instructions and server card: expiry_30d, discipline_new, status_change. (The MCP Registry description field caps at 100 characters, so the registry entry carries a short description; the full WRF declaration lives on the server's own surfaces.)
- add_to_roster and check_roster ship with the exact shared names and shapes. Sibling refs return FOREIGN_REF with the owning server named in check_roster, and a clean error naming the right server in add_to_roster.
- Golden G10 verified live: check_roster summary {DISCIPLINED 1, VALID 1, FOREIGN_REF 2} on the cross-kind roster (2 licenses, 1 restaurant-risk NYC location, 1 childcare TX facility).
- wrf_adapter.py runs on real data; wrf-sample.json holds 3 real WRF rows (TX Smith, CO Aung, CT Wilson).
- Honest WRF caveat, documented in GOLDEN.md: license numbers are per-type sequences on all three boards, so a bare fleet_ref can map to many people. add_to_roster returns AMBIGUOUS with candidate wrf_rows rather than picking one; the stored row's display_name and attributes.license_type disambiguate in check_roster.

## Registry
- Published: app.classactionhero/license-roster version 1.0.0, status active, published 2026-12-28T23:09:01Z, isLatest true. Read-back saved in registry-readback.json.
- Publish notes: registry description is capped at 100 characters (first attempt 422, shortened). mcp-publisher login needed the hex key form (key.hex), same as build #2.

## Monetization (staged, no sends)
- monetization/PRICING.md: $0.25 per single check, $0.10 per roster member, $49/mo roster monitoring to 100 members, $149/mo to 500, $499/mo agency license. Positioned against Certemy $1 per verification and Checkr $12 per check.
- monetization/MARKETPLACES.md: API.market and MCPize listing copy, ready to paste, not submitted.
- monetization/LICENSE-OFFER.md: $499/mo B2B license draft for staffing agencies. Staged only. Nothing sent.

## Economics and kill criterion
- Running cost: $0 (free Worker, public Socrata, no keys).
- Kill criterion: zero agency license interest AND under 200 external checks in 60 days, then drop to lookup-only maintenance (keep the Worker live, stop expansion and outreach).
- First-dollar deadline: 2027-01-31.

## Blockers
- None for the build. Known data limits, all disclosed in payloads: TX and CT publish no discipline field; TX expiration is text (expiring_soon matches date strings exactly); CT data contains a junk year-3004 expiration on at least one record (per-record verdicts unaffected).
- Socrata anonymous queries from the Worker are occasionally slow (board_coverage count(*) can take tens of seconds); the tool degrades to the build-time fallback counts with the error noted rather than failing.

Chassis: 1.1.1 (fleet single-source, adopted 2026-12-28, missing-items WS2; pointers + key rollup + skills serving + /privacy live, golden verify ALL PASS post-deploy).
