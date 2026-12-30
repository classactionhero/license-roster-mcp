# PRICING, License Roster Monitoring MCP

Positioning rule: single lookup is a commodity (a Dec 2026 entrant sells full license results at $0.03). We do not compete on lookup. We sell the roster layer: batch verdicts, expiry alerts, discipline flags, and an audit-ready as-of stamp, priced under the incumbents who sell that layer today.

## What payers already pay (SWEEP2, Dec 2026)
- Certemy: $3 per user per month tracking ($2.40 annual), plus $1 per primary-source verification ($0.80 annual).
- Checkr: $12 per professional license verification, as a background-screening add-on.
- Harbor Compliance and LicenseLogix: $500 plus state fees, or quote-only enterprise.

## Our ladder
- Anonymous free tier: 25 tool calls per day (fleet standard). Enough to evaluate against a real roster sample.
- Free API key: 1,000 calls per day, one key works across the fleet.
- Per-check paid tier: $1 per member inside a roster_check batch, gated on a paid-tier fleet key (paid, growth, data or license) and live since 2026-12-30 (chassis paidRequired gate, wave 1; price approved Dec 28, 2026). Single check_license calls stay free as the taste (fleet caps apply). $1 matches Certemy's $1 primary-source verification and is one twelfth of Checkr's $12 check, while returning more: a verdict, days to expiry, discipline flag where the board publishes one, and the board as-of stamp.
- Roster Monitoring plan (the real product): $49 per month per board-state for rosters up to 100 members, weekly automated roster_check with an alert digest of EXPIRED, DISCIPLINED, EXPIRING, NOT_FOUND, and AMBIGUOUS members. $149 per month up to 500 members across all three boards.
- Agency License: $499 per month flat (see LICENSE-OFFER.md): unlimited roster checks across TX, CO, CT for one agency, all locations, priority support, and first access to new boards as they land.

## Why the margin lives here
A roster_check of 50 members is 50 verifications. At Certemy prices that roster costs $50 per sweep plus $150 per month in tracking seats. At Checkr prices it is $600 per sweep. Our marginal cost is Socrata queries on a free Worker, effectively zero. Any price in the ladder above is almost pure margin, and the buyer still saves 75 to 95 percent against the incumbent line item.

## Pricing guardrails
- Never price single lookup against the $0.03 entrants; bundle it into roster value.
- The FCRA framing stays in every payload at every tier: monitoring of existing rosters, not a consumer report, not for hiring, firing, or eligibility decisions. No tier sells eligibility decisions.
