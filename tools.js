const NOTICE = "License monitoring for existing rosters. Not a consumer report and not for hiring, firing, or eligibility decisions.";
const FALLBACK_FRESHNESS = { probed_at: "2026-12-28", boards: { TX: 1009977, CO: 1625268, CT: 2693269 }, note: "Fallback from refresh.py probe on 2026-12-28. Live counts are in board_coverage." };

const BOARDS = {
  TX: {
    board: "TX", state: "Texas", agency: "Texas Department of Licensing and Regulation (TDLR)",
    domain: "data.texas.gov", dataset: "7358-krk7", dataset_name: "TDLR, All Licenses",
    refresh_cadence: "Board-published Socrata dataset, updated by TDLR (metadata updated 2026-12-23 at build time); this server queries live at call time.",
    number_field: "license_number", exp_field: "license_expiration_date_mmddccyy", exp_format: "mdy",
    type_field: "license_type", status_field: null, discipline_fields: [],
    discipline_note: "Texas TDLR open dataset carries no discipline or enforcement field. A TX result never implies a clean discipline record; check the TDLR enforcement actions database separately.",
    professions: "Trades and occupations licensed by TDLR: electricians, A/C and refrigeration, cosmetology, barbers, tow operators, elevator, water well, and 40 plus other license types.",
  },
  CO: {
    board: "CO", state: "Colorado", agency: "Colorado Department of Regulatory Agencies (DORA)",
    domain: "data.colorado.gov", dataset: "7s5z-vewr", dataset_name: "Professional and Occupational Licenses in Colorado",
    refresh_cadence: "Daily per the board source table; this server queries live at call time.",
    number_field: "licensenumber", exp_field: "licenseexpirationdate", exp_format: "iso",
    type_field: "licensetype", status_field: "licensestatusdescription",
    discipline_fields: ["programaction", "disciplineeffectivedate", "disciplinecompletedate", "casenumber"],
    discipline_note: "Colorado DORA publishes program action and discipline dates on the license record itself; discipline_search reads those fields.",
    professions: "DORA professions: healthcare (pharmacy, nursing support, therapy), cosmetology and barbering, real estate adjacent types, accountancy, engineering, and other regulated occupations.",
  },
  CT: {
    board: "CT", state: "Connecticut", agency: "Connecticut eLicense (multi-agency, incl. DCP and DPH)",
    domain: "data.ct.gov", dataset: "ngch-56tr", dataset_name: "State Licenses and Credentials",
    refresh_cadence: "Daily per the board source table; this server queries live at call time.",
    number_field: "credentialnumber", exp_field: "expirationdate", exp_format: "iso",
    type_field: "credential", status_field: "status", discipline_fields: [],
    discipline_note: "Connecticut eLicense open dataset carries status and status reason but no discipline or enforcement field. A CT result never implies a clean discipline record.",
    professions: "All Connecticut state credentials in eLicense: nurses, EMTs, pharmacists, trades, real estate, and hundreds of other credential types.",
  },
};

let _cache = null;
async function loadData(env) {
  if (_cache) return _cache;
  _cache = { boards: BOARDS, fallback: FALLBACK_FRESHNESS, notice: NOTICE };
  return _cache;
}
function dataBlock(data) {
  const counts = {};
  for (const b of Object.values(BOARDS)) counts[b.board] = (data.fallback.boards[b.board] ?? "live query, see board_coverage");
  return {
    mode: "live Socrata queries at call time",
    boards: Object.keys(BOARDS),
    notice: NOTICE,
  };
}
async function dataBlockSafe(env) {
  try { return dataBlock(await loadData(env)); } catch { return { boards: Object.keys(BOARDS), notice: NOTICE }; }
}

function socrataUrl(cfg, params) {
  const u = new URL(`https://${cfg.domain}/resource/${cfg.dataset}.json`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.searchParams.set(k, String(v));
  return u.toString();
}
async function socrata(cfg, params) {
  const res = await fetch(socrataUrl(cfg, params), {
    headers: { "User-Agent": "license-roster-mcp/1.0 (https://license-roster-mcp.jzeichner.workers.dev/mcp)" },
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`Socrata ${cfg.domain} HTTP ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body)) throw new Error(`Socrata ${cfg.domain} returned a non-array payload`);
  return body;
}
function esc(s) { return String(s).replace(/'/g, "''"); }
function nameTokens(name) {
  return String(name || "").toUpperCase().replace(/,/g, " ").split(/\s+/).filter((t) => t.length > 1);
}
function parseExp(cfg, raw) {
  if (!raw) return null;
  if (cfg.exp_format === "mdy") {
    const m = String(raw).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!m) return null;
    return new Date(Date.UTC(+m[3], +m[1] - 1, +m[2]));
  }
  const d = new Date(raw);
  return isNaN(d) ? null : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
function todayUTC() { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())); }
function daysLeft(exp) { if (!exp) return null; return Math.round((exp - todayUTC()) / 86400000); }
function fmtDate(d) { return d ? d.toISOString().slice(0, 10) : null; }

function normalizeRecord(cfg, r) {
  let name = null;
  if (cfg.board === "TX") name = r.owner_name || r.business_name || null;
  else if (cfg.board === "CO") name = [r.firstname, r.middlename, r.lastname].filter(Boolean).join(" ") || r.entityname || null;
  else if (cfg.board === "CT") name = r.name || r.businessname || null;
  const exp = parseExp(cfg, r[cfg.exp_field]);
  const rec = {
    board: cfg.board, state: cfg.state, agency: cfg.agency,
    name, license_number: r[cfg.number_field] || null,
    license_type: r[cfg.type_field] || null,
    status: cfg.status_field ? (r[cfg.status_field] || null) : null,
    expiration_date: fmtDate(exp), days_to_expiry: daysLeft(exp),
    city: r.city || null,
  };
  if (cfg.board === "TX") { rec.license_subtype = r.license_subtype || null; rec.business_name = r.business_name || null; rec.county = r.business_county || r.mailing_address_county || null; }
  if (cfg.board === "CO") {
    rec.first_issue_date = r.licensefirstissuedate ? String(r.licensefirstissuedate).slice(0, 10) : null;
    rec.last_renewed_date = r.licenselastreneweddate ? String(r.licenselastreneweddate).slice(0, 10) : null;
    rec.discipline = r.programaction ? { program_action: r.programaction, case_number: r.casenumber || null, effective_date: r.disciplineeffectivedate || null, complete_date: r.disciplinecompletedate || null } : null;
    rec.verify_url = r.linktoverifylicense && r.linktoverifylicense.url ? r.linktoverifylicense.url : null;
  }
  if (cfg.board === "CT") {
    rec.status_reason = r.statusreason || null;
    rec.full_credential_code = r.fullcredentialcode || null;
    rec.issue_date = r.issuedate ? String(r.issuedate).slice(0, 10) : null;
    rec.record_refreshed_on = r.recordrefreshedon ? String(r.recordrefreshedon).slice(0, 10) : null;
  }
  const BOARD_REF = { TX: "TX-TDLR", CO: "CO-DORA", CT: "CT-ELICENSE" };
  rec.fleet_ref = rec.license_number ? `license-roster:${BOARD_REF[cfg.board]}:${rec.license_number}` : null;
  rec.wrf_row = {
    roster_id: null,
    entity: {
      kind: "license",
      fleet_ref: rec.fleet_ref,
      display_name: rec.name,
      jurisdiction: cfg.board,
      attributes: {
        board: cfg.board, agency: cfg.agency, license_number: rec.license_number,
        license_type: rec.license_type, status: rec.status,
        expiration_date: rec.expiration_date, days_to_expiry: rec.days_to_expiry,
        discipline: rec.discipline || null,
      },
    },
    watch: { events: ["expiry_30d", "discipline_new", "status_change"], channels: ["webhook", "email"] },
  };
  return rec;
}

const WRF_EVENTS = ["expiry_30d", "discipline_new", "status_change"];
const BOARD_FROM_REF = { "TX-TDLR": "TX", "CO-DORA": "CO", "CT-ELICENSE": "CT" };
const SIBLING_OWNERS = { "restaurant-risk": "restaurant-risk MCP server", "childcare": "childcare MCP server", "license-roster": "license-roster MCP server (this server)" };
function refOwner(fleetRef) {
  const prefix = String(fleetRef || "").split(":")[0];
  return SIBLING_OWNERS[prefix] || null;
}

function verdictFor(cfg, rec) {
  if (rec.discipline && rec.discipline.program_action) return "DISCIPLINED";
  const status = (rec.status || "").toUpperCase();
  if (status && !/ACTIVE|CURRENT/.test(status)) {
    if (/REVOK|SUSPEND|DISCIPLIN/.test(status)) return "DISCIPLINED";
    return "EXPIRED";
  }
  if (rec.days_to_expiry !== null) {
    if (rec.days_to_expiry < 0) return "EXPIRED";
    if (rec.days_to_expiry <= 90) return "EXPIRING";
  }
  return "VALID";
}

function nameMatches(cfg, recName, queryName) {
  if (!queryName) return true;
  const toks = nameTokens(queryName);
  const hay = String(recName || "").toUpperCase();
  return toks.every((t) => hay.includes(t));
}

async function findRecords(cfg, { license_number, name, limit }) {
  const lim = limit || 10;
  if (license_number) {
    const rows = await socrata(cfg, { [cfg.number_field]: String(license_number), $limit: lim });
    let recs = rows.map((r) => normalizeRecord(cfg, r));
    if (cfg.board === "CT" && !recs.length) {
      const rows2 = await socrata(cfg, { fullcredentialcode: String(license_number), $limit: lim });
      recs = rows2.map((r) => normalizeRecord(cfg, r));
    }
    if (name) {
      const matched = recs.filter((r) => nameMatches(cfg, r.name, name));
      if (matched.length) return matched;
    }
    return recs;
  }
  if (name) {
    const toks = nameTokens(name);
    if (!toks.length) return [];
    let where;
    if (cfg.board === "CO") {
      const last = toks[toks.length - 1];
      const first = toks[0];
      where = toks.length > 1
        ? `upper(lastname)='${esc(last)}' AND upper(firstname) like '${esc(first)}%'`
        : `upper(lastname)='${esc(last)}'`;
    } else if (cfg.board === "TX") {
      where = toks.map((t) => `upper(owner_name) like '%${esc(t)}%'`).join(" AND ");
    } else {
      where = toks.map((t) => `upper(name) like '%${esc(t)}%'`).join(" AND ");
    }
    const rows = await socrata(cfg, { $where: where, $limit: lim, $order: `${cfg.exp_field} DESC` });
    return rows.map((r) => normalizeRecord(cfg, r));
  }
  return [];
}

function resolveVerdict(cfg, recs, query) {
  const asOf = new Date().toISOString();
  if (!recs.length) {
    return { verdict: "NOT_FOUND", board: cfg.board, matched: false, record: null, candidates: [], notice: NOTICE, as_of: asOf,
      detail: `No ${cfg.state} record matched ${query.license_number ? "license number " + query.license_number : "name " + query.name} in the ${cfg.agency} dataset.` };
  }
  let pool = recs;
  if (query.name) {
    const m = pool.filter((r) => nameMatches(cfg, r.name, query.name));
    if (m.length) pool = m;
  }
  if (query.license_type) {
    const t = pool.filter((r) => (r.license_type || "").toUpperCase() === String(query.license_type).toUpperCase());
    if (t.length) pool = t;
  }
  const distinct = new Map();
  for (const r of pool) distinct.set(`${r.name}|${r.license_type}|${r.license_number}`, r);
  const uniq = [...distinct.values()];
  if (uniq.length > 1 && !query.license_number) {
    return { verdict: "AMBIGUOUS", board: cfg.board, matched: false, record: null, candidates: uniq.slice(0, 5), notice: NOTICE, as_of: asOf,
      detail: `${uniq.length} distinct ${cfg.state} records match that name. Disambiguate with a license number or license type; no record was silently picked.` };
  }
  if (uniq.length > 1 && query.license_number && !query.name) {
    return { verdict: "AMBIGUOUS", board: cfg.board, matched: false, record: null, candidates: uniq.slice(0, 5), notice: NOTICE, as_of: asOf,
      detail: `License number ${query.license_number} maps to ${uniq.length} distinct ${cfg.state} records (numbers repeat across license types on this board). Add the holder name to disambiguate.` };
  }
  const rec = uniq[0];
  return { verdict: verdictFor(cfg, rec), board: cfg.board, matched: true, record: rec, candidates: [], notice: NOTICE, as_of: asOf,
    detail: `${rec.name || "Record"} holds ${cfg.state} ${rec.license_type || "license"} number ${rec.license_number}, expiring ${rec.expiration_date || "on a date the board does not publish"}${rec.days_to_expiry !== null ? ` (${rec.days_to_expiry} days)` : ""}.` };
}

const TOOLS = {
  check_license: {
    title: "Check one license",
    description: "Is this person's license valid? Pass a board (TX, CO, or CT) plus a license_number, a holder name, or both, and get one verdict: VALID, EXPIRING (with days left), EXPIRED, DISCIPLINED, NOT_FOUND, or AMBIGUOUS (with candidates, when a number or name maps to several people) — plus the matched record facts and an FCRA framing notice. Queried live from the board's Socrata dataset at call time.",
    example: "check_license with board CO and license_number 373",
    inputSchema: {
      type: "object",
      properties: {
        board: { type: "string", enum: ["TX", "CO", "CT"], description: "Board: TX Texas TDLR, CO Colorado DORA, CT Connecticut eLicense" },
        license_number: { type: "string", description: "License or credential number as printed on the credential" },
        name: { type: "string", description: "Holder name, any order, used alone or to disambiguate a number" },
      },
      required: ["board"],
    },
    outputSchema: envelopeSchema({
      verdict: { type: "string" }, board: { type: "string" }, matched: { type: "boolean" },
      record: { type: ["object", "null"] }, candidates: { type: "array" }, notice: { type: "string" },
    }, ["verdict", "notice"]),
    annotations: READ_ONLY,
    async run(args, data) {
      const cfg = BOARDS[String(args.board || "").toUpperCase()];
      if (!cfg) return toolError("board is required and must be TX, CO, or CT. Call board_coverage for the covered boards.");
      if (!args.license_number && !args.name) return toolError("pass license_number, name, or both.");
      try {
        const recs = await findRecords(cfg, { license_number: args.license_number, name: args.name, limit: 10 });
        const out = resolveVerdict(cfg, recs, args);
        return dataResult({ tool: "check_license", ...out }, data);
      } catch (e) { return toolError(`check_license failed: ${e.message}`); }
    },
  },

  roster_check: {
    title: "Check a whole roster (batch verdicts)",
    description: "Is everyone on this staff roster still licensed? Pass up to 50 members, each {board, license_number?, name?}, and get summary verdict counts first, then a per-member verdict (VALID, EXPIRING, EXPIRED, DISCIPLINED, NOT_FOUND, AMBIGUOUS) with the matched record, checked live against the boards. Partial or multi-person matches are flagged AMBIGUOUS with candidates, never silently matched. Includes the FCRA framing notice. For one person use check_license instead — it returns the full single record; roster_check is the batch table for a whole staff list.",
    example: "roster_check with members [{board: CO, license_number: 373, name: Pitts}, {board: CT, license_number: 13749}]",
    inputSchema: {
      type: "object",
      properties: {
        members: { description: "Roster members to check, up to 50. Each member is an object {board (required), license_number?, name?, license_type?, ref?}; give a license_number, a name, or both per member.",
          type: "array", maxItems: 50,
          items: {
            type: "object",
            properties: {
              board: { description: "Board code for this member: TX (Texas TDLR), CO (Colorado DORA), or CT (Connecticut eLicense).", type: "string", enum: ["TX", "CO", "CT"] },
              license_number: { description: "This member's license or credential number on that board.", type: "string" },
              name: { description: "This member's holder name as it appears on the board record; used alone or to disambiguate a number.", type: "string" },
              license_type: { type: "string", description: "Optional license or credential type, used to disambiguate numbers that repeat across types" },
              ref: { type: "string", description: "Your own roster id for this member, echoed back" },
            },
            required: ["board"],
          },
        },
      },
      required: ["members"],
    },
    outputSchema: envelopeSchema({
      summary: { type: "object" }, results: { type: "array" }, notice: { type: "string" },
    }, ["summary", "notice"]),
    annotations: READ_ONLY,
    // Paid gate (chassis v1.2.7, wave 1): paid-tier fleet key only,
    // $1 per member checked (approved Dec 28, 2026). Hard gate, no
    // taste: check_license is the free taste for this server.
    paidRequired: true,
    paidPrice: { amount_usd: 1, unit: "per member checked", label: "$1 per member checked" },
    paidRequiredNote: "summary verdict counts plus one verdict per member (VALID, EXPIRING, EXPIRED, DISCIPLINED, NOT_FOUND, AMBIGUOUS) with the matched board record, for up to 50 members in one call",
    paidRequiredFreeSibling: { tool: "check_license", why: "single license checks stay free (fleet caps apply); roster_check is the paid batch rung at $1 per member checked" },
    async run(args, data) {
      const members = Array.isArray(args.members) ? args.members.slice(0, 50) : null;
      if (!members || !members.length) return toolError("members must be a non-empty array of up to 50 {board, license_number?, name?, ref?} entries.");
      const results = [];
      const summary = { total: members.length, VALID: 0, EXPIRING: 0, EXPIRED: 0, DISCIPLINED: 0, NOT_FOUND: 0, AMBIGUOUS: 0, ERROR: 0 };
      for (const m of members) {
        const cfg = BOARDS[String(m.board || "").toUpperCase()];
        if (!cfg || (!m.license_number && !m.name)) {
          summary.ERROR += 1;
          results.push({ ref: m.ref || null, board: m.board || null, verdict: "ERROR", detail: "Each member needs a valid board (TX, CO, CT) and a license_number or a name.", notice: NOTICE });
          continue;
        }
        try {
          const recs = await findRecords(cfg, { license_number: m.license_number, name: m.name, limit: 25 });
          const out = resolveVerdict(cfg, recs, m);
          summary[out.verdict] = (summary[out.verdict] || 0) + 1;
          results.push({ ref: m.ref || null, query: { board: cfg.board, license_number: m.license_number || null, name: m.name || null }, ...out });
        } catch (e) {
          summary.ERROR += 1;
          results.push({ ref: m.ref || null, board: cfg.board, verdict: "ERROR", detail: `Board query failed: ${e.message}`, notice: NOTICE });
        }
      }
      const attention = results.filter((r) => ["EXPIRED", "DISCIPLINED", "EXPIRING", "NOT_FOUND", "AMBIGUOUS"].includes(r.verdict)).length;
      return dataResult({ tool: "roster_check", summary, needs_attention: attention, results, notice: NOTICE, as_of: new Date().toISOString() }, data);
    },
  },

  expiring_soon: {
    title: "Licenses expiring inside a window",
    description: "Which licenses on this board expire in the next N days? Returns active credentials expiring within the window (default 90 days, max 365), soonest first, each with holder, license type, expiration date, and exact days left. Optionally filter by profession or license type text. This is the renewal alert list a roster manager works from each week.",
    example: "expiring_soon with board CO, days 30, limit 10",
    inputSchema: {
      type: "object",
      properties: {
        board: { description: "Board to scan: TX (Texas TDLR), CO (Colorado DORA), or CT (Connecticut eLicense).", type: "string", enum: ["TX", "CO", "CT"] },
        days: { type: "integer", minimum: 1, maximum: 365, description: "Window in days from today, default 90" },
        profession: { type: "string", description: "Optional text filter matched against the license or credential type" },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Max rows, default 25" },
      },
      required: ["board"],
    },
    outputSchema: envelopeSchema({
      expiring: { type: "array" }, count: { type: "integer" }, notice: { type: "string" },
    }, ["notice"]),
    annotations: READ_ONLY,
    async run(args, data) {
      const cfg = BOARDS[String(args.board || "").toUpperCase()];
      if (!cfg) return toolError("board is required and must be TX, CO, or CT.");
      const days = Math.min(365, Math.max(1, args.days || 90));
      const limit = Math.min(100, Math.max(1, args.limit || 25));
      try {
        let rows;
        if (cfg.board === "TX") {
          // TX expiration is an MM/DD/YYYY text field, so SoQL cannot range
          // it. Exact route: enumerate every date string inside the window
          // and match with IN, which is precise and indexed by value.
          const strs = [];
          for (let i = 0; i <= days; i++) {
            const d = new Date(todayUTC().getTime() + i * 86400000);
            const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
            const dd = String(d.getUTCDate()).padStart(2, "0");
            strs.push(`'${mm}/${dd}/${d.getUTCFullYear()}'`);
          }
          let where = `${cfg.exp_field} in(${strs.join(",")})`;
          if (args.profession) where += ` AND upper(license_type) like '%${esc(String(args.profession).toUpperCase())}%'`;
          rows = await socrata(cfg, { $where: where, $limit: 5000, $select: `license_number,license_type,license_subtype,owner_name,business_name,business_county,license_expiration_date_mmddccyy` });
        } else {
          const now = todayUTC();
          const until = new Date(now.getTime() + days * 86400000);
          const iso = (d) => d.toISOString().slice(0, 19);
          const whereParts = [`${cfg.exp_field} between '${iso(now)}' and '${iso(until)}'`];
          if (cfg.board === "CO") whereParts.push(`licensestatusdescription='Active'`);
          if (cfg.board === "CT") whereParts.push(`status='ACTIVE'`);
          if (args.profession) whereParts.push(`upper(${cfg.type_field}) like '%${esc(String(args.profession).toUpperCase())}%'`);
          rows = await socrata(cfg, { $where: whereParts.join(" AND "), $order: `${cfg.exp_field} ASC`, $limit: limit });
        }
        let recs = rows.map((r) => normalizeRecord(cfg, r));
        if (cfg.board === "TX") {
          recs = recs.filter((r) => r.days_to_expiry !== null && r.days_to_expiry >= 0 && r.days_to_expiry <= days);
          if (args.profession) recs = recs.filter((r) => (r.license_type || "").toUpperCase().includes(String(args.profession).toUpperCase()));
          recs.sort((a, b) => a.days_to_expiry - b.days_to_expiry);
          recs = recs.slice(0, limit);
        }
        const expiring = recs.map((r) => ({ ...r, verdict: verdictFor(cfg, r) }));
        return dataResult({ tool: "expiring_soon", board: cfg.board, state: cfg.state, window_days: days, count: expiring.length, expiring, notice: NOTICE, as_of: new Date().toISOString(),
          note: cfg.board === "TX" ? "Texas expiration dates are published as MM/DD/YYYY text; this list matches every date string inside the window exactly (IN query) and is capped at the limit after sorting soonest first." : "Exact live range query against the board dataset." }, data);
      } catch (e) { return toolError(`expiring_soon failed: ${e.message}`); }
    },
  },

  discipline_search: {
    title: "Search discipline and enforcement fields",
    description: "Has this license holder been disciplined? Checks what discipline or enforcement information a board publishes for one person, by name or license number. Colorado DORA carries program action, case number, and discipline dates on the record. Texas TDLR and Connecticut eLicense open datasets carry NO discipline field, and the payload says so plainly instead of implying a clean record — never treat a no-field board as a clean bill.",
    example: "discipline_search with board CO and license_number 19190",
    inputSchema: {
      type: "object",
      properties: {
        board: { description: "Board to check: TX (Texas TDLR), CO (Colorado DORA), or CT (Connecticut eLicense). Only Colorado publishes discipline fields; the TX and CT results say so plainly instead of implying a clean record.", type: "string", enum: ["TX", "CO", "CT"] },
        license_number: { description: "License or credential number to check; give license_number, name, or both.", type: "string" },
        name: { description: "Holder name to check; give license_number, name, or both.", type: "string" },
      },
      required: ["board"],
    },
    outputSchema: envelopeSchema({
      discipline_data_available: { type: "boolean" }, records: { type: "array" }, notice: { type: "string" },
    }, ["notice"]),
    annotations: READ_ONLY,
    async run(args, data) {
      const cfg = BOARDS[String(args.board || "").toUpperCase()];
      if (!cfg) return toolError("board is required and must be TX, CO, or CT.");
      if (!args.license_number && !args.name) return toolError("pass license_number, name, or both.");
      try {
        const recs = await findRecords(cfg, { license_number: args.license_number, name: args.name, limit: 10 });
        const has = cfg.discipline_fields.length > 0;
        const records = recs.map((r) => ({ name: r.name, license_number: r.license_number, license_type: r.license_type, status: r.status, expiration_date: r.expiration_date, discipline: r.discipline || null, verdict: verdictFor(cfg, r), fleet_ref: r.fleet_ref, wrf_row: r.wrf_row }));
        const withDiscipline = records.filter((r) => r.discipline).length;
        return dataResult({ tool: "discipline_search", board: cfg.board, state: cfg.state,
          discipline_data_available: has,
          discipline_fields_on_this_board: cfg.discipline_fields,
          board_discipline_note: cfg.discipline_note,
          records_found: records.length, records_with_discipline: has ? withDiscipline : null,
          records, notice: NOTICE, as_of: new Date().toISOString(),
          interpretation: has
            ? (withDiscipline ? `${withDiscipline} matched record(s) carry a published program action. Read the action and dates on each record.` : "Matched records carry no program action in the DORA dataset as of this query.")
            : "This board publishes no discipline field in its open dataset. Absence here is absence of data, not evidence of a clean record." }, data);
      } catch (e) { return toolError(`discipline_search failed: ${e.message}`); }
    },
  },

  add_to_roster: {
    title: "Add one license to a watchlist roster (WRF v1)",
    description: "Start watching this license for changes. Pass a WRF fleet_ref such as license-roster:CO-DORA:19190; the license is validated against this server's live board data and you get back its canonical Watchlist Roster Format (WRF v1) row, ready to store in a roster and re-check with check_roster. This server's watch events are expiry_30d, discipline_new, and status_change. A fleet_ref owned by a sibling server (restaurant-risk or childcare) returns a clean error naming the right server.",
    example: "add_to_roster with fleet_ref license-roster:CO-DORA:19190",
    inputSchema: {
      type: "object",
      properties: { fleet_ref: { type: "string", description: "WRF fleet_ref, format license-roster:<BOARD>:<license_number> with BOARD one of TX-TDLR, CO-DORA, CT-ELICENSE" } },
      required: ["fleet_ref"],
    },
    outputSchema: envelopeSchema({ fleet_ref: { type: "string" }, wrf_row: { type: ["object", "null"] }, verdict: { type: "string" }, notice: { type: "string" } }, ["notice"]),
    annotations: READ_ONLY,
    async run(args, data) {
      const ref = String(args.fleet_ref || "").trim();
      if (!ref) return toolError("fleet_ref is required, format license-roster:<BOARD>:<license_number>.");
      const parts = ref.split(":");
      if (parts[0] !== "license-roster") {
        const owner = refOwner(ref);
        return toolError(owner ? `fleet_ref ${ref} belongs to the ${owner}, not this server. Call add_to_roster on that server to validate it.` : `fleet_ref ${ref} has an unrecognized server prefix. This server owns license-roster: refs only.`);
      }
      const boardCode = BOARD_FROM_REF[parts[1] || ""];
      const number = parts.slice(2).join(":");
      if (!boardCode || !number) return toolError("license fleet_ref must be license-roster:<BOARD>:<license_number> with BOARD one of TX-TDLR, CO-DORA, CT-ELICENSE.");
      const cfg = BOARDS[boardCode];
      try {
        const recs = await findRecords(cfg, { license_number: number, limit: 25 });
        if (!recs.length) return toolError(`No ${cfg.state} record found for ${ref}; nothing was added. Check the number against the board and retry.`);
        const distinct = new Map();
        for (const r of recs) distinct.set(`${r.name}|${r.license_type}|${r.license_number}`, r);
        const uniq = [...distinct.values()];
        if (uniq.length > 1) {
          return dataResult({ tool: "add_to_roster", fleet_ref: ref, wrf_row: null, verdict: "AMBIGUOUS", candidates: uniq.slice(0, 5).map((r) => ({ fleet_ref: r.fleet_ref, wrf_row: r.wrf_row })), notice: NOTICE, as_of: new Date().toISOString(), detail: `${uniq.length} distinct ${cfg.state} records share this license number across license types, so the bare ref does not identify one person. Pick the candidate whose wrf_row matches your roster member and keep its attributes with the row.` }, data);
        }
        const rec = uniq[0];
        return dataResult({ tool: "add_to_roster", fleet_ref: rec.fleet_ref, wrf_row: rec.wrf_row, verdict: verdictFor(cfg, rec), record: rec, wrf_capabilities: WRF_EVENTS, notice: NOTICE, as_of: new Date().toISOString() }, data);
      } catch (e) { return toolError(`add_to_roster failed: ${e.message}`); }
    },
  },

  check_roster: {
    title: "Check a WRF roster (cross-server verdict table)",
    description: "Has anything on my watch roster changed? Pass an array of WRF rows or plain fleet_ref strings (the shared Watchlist Roster Format v1 used identically by the license-roster, restaurant-risk, and childcare servers) and get ONE verdict table: summary counts first, then per row {fleet_ref, display_name, verdict, as_of, source}. Licenses owned by this server get live verdicts; rows owned by sibling servers report FOREIGN_REF with the owning server named and are never dropped, so one roster file can be checked across the suite one server at a time.",
    example: "check_roster with roster [license-roster:CO-DORA:373, restaurant-risk:NYC:12345678]",
    inputSchema: {
      type: "object",
      properties: {
        roster: { description: "Array of up to 50 WRF rows (objects) or plain fleet_ref strings, for example [\"license-roster:CO-DORA:373\", \"restaurant-risk:NYC:12345678\"]. Rows owned by sibling servers report FOREIGN_REF and are never dropped.",
          type: "array", maxItems: 50,
          items: {
            description: "A WRF row object ({entity: {fleet_ref, ...}}) or a plain fleet_ref string",
            anyOf: [{ type: "string" }, { type: "object", properties: { fleet_ref: { type: "string", description: "The row's fleet_ref, for example \"license-roster:CO-DORA:373\" (top-level form of a WRF row)" }, entity: { type: "object", description: "The WRF row's entity object, as returned by add_to_roster", properties: { fleet_ref: { type: "string", description: "The entity's fleet_ref, for example \"license-roster:CO-DORA:373\"" }, display_name: { type: "string", description: "The entity's display name, echoed in the verdict table" } } } } }],
          },
        },
      },
      required: ["roster"],
    },
    outputSchema: envelopeSchema({ summary: { type: "object" }, rows: { type: "array" }, notice: { type: "string" } }, ["summary", "notice"]),
    annotations: READ_ONLY,
    async run(args, data) {
      const roster = Array.isArray(args.roster) ? args.roster.slice(0, 50) : null;
      if (!roster || !roster.length) return toolError("roster must be a non-empty array of WRF rows or fleet_ref strings (max 50).");
      const rows = [];
      const summary = { total: roster.length };
      const bump = (v) => { summary[v] = (summary[v] || 0) + 1; };
      for (const item of roster) {
        const ref = typeof item === "string" ? item : (item && item.entity && item.entity.fleet_ref) || (item && item.fleet_ref) || null;
        const givenName = item && typeof item === "object" && item.entity ? item.entity.display_name : null;
        const asOf = new Date().toISOString();
        if (!ref) { bump("INVALID_REF"); rows.push({ fleet_ref: null, display_name: givenName || null, verdict: "INVALID_REF", as_of: asOf, source: SOURCE }); continue; }
        const parts = ref.split(":");
        if (parts[0] !== "license-roster") {
          bump("FOREIGN_REF");
          rows.push({ fleet_ref: ref, display_name: givenName || null, verdict: "FOREIGN_REF", owner: refOwner(ref) || "unknown sibling server", as_of: asOf, source: SOURCE, detail: `Owned by the ${refOwner(ref) || "unknown sibling server"}; check it there with the same check_roster shape.` });
          continue;
        }
        const boardCode = BOARD_FROM_REF[parts[1] || ""];
        const number = parts.slice(2).join(":");
        if (!boardCode || !number) { bump("INVALID_REF"); rows.push({ fleet_ref: ref, display_name: givenName || null, verdict: "INVALID_REF", as_of: asOf, source: SOURCE }); continue; }
        const cfg = BOARDS[boardCode];
        const boardSource = `${cfg.agency} via Socrata (${cfg.domain} dataset ${cfg.dataset})`;
        const typeHint = item && typeof item === "object" && item.entity && item.entity.attributes ? item.entity.attributes.license_type : null;
        try {
          const recs = await findRecords(cfg, { license_number: number, limit: 25 });
          const out = resolveVerdict(cfg, recs, { license_number: number, name: givenName || undefined, license_type: typeHint || undefined });
          bump(out.verdict);
          rows.push({ fleet_ref: ref, display_name: out.record ? out.record.name : givenName, verdict: out.verdict, as_of: asOf, source: boardSource, record: out.record || undefined, candidates: out.candidates && out.candidates.length ? out.candidates : undefined });
        } catch (e) {
          bump("ERROR");
          rows.push({ fleet_ref: ref, display_name: givenName || null, verdict: "ERROR", as_of: asOf, source: boardSource, detail: e.message });
        }
      }
      return dataResult({ tool: "check_roster", summary, rows, wrf_capabilities: WRF_EVENTS, notice: NOTICE, as_of: new Date().toISOString() }, data);
    },
  },

  board_coverage: {
    title: "Board coverage, counts, and cadence",
    description: "Which boards and professions does this server actually cover? Returns each board with its agency, Socrata dataset id, live row count queried at call time, refresh cadence, professions covered, status and discipline field availability, and the known gaps (notably that Texas and Connecticut publish no discipline field). Call first to scope a roster before running roster_check.",
    example: "board_coverage with no arguments",
    inputSchema: { type: "object", properties: {} },
    outputSchema: envelopeSchema({ boards: { type: "array" }, notice: { type: "string" } }, ["notice"]),
    annotations: READ_ONLY,
    async run(args, data) {
      const boards = [];
      for (const cfg of Object.values(BOARDS)) {
        let live = null, liveError = null;
        try {
          const rows = await socrata(cfg, { $select: "count(*) as n" });
          live = rows && rows[0] ? Number(rows[0].n) : null;
        } catch (e) { liveError = e.message; }
        boards.push({
          board: cfg.board, state: cfg.state, agency: cfg.agency,
          dataset: `${cfg.domain} dataset ${cfg.dataset} (${cfg.dataset_name})`,
          api_base: `https://${cfg.domain}/resource/${cfg.dataset}.json`,
          live_row_count: live, live_count_error: liveError,
          refresh_cadence: cfg.refresh_cadence,
          professions_covered: cfg.professions,
          has_status_field: !!cfg.status_field,
          has_discipline_field: cfg.discipline_fields.length > 0,
          discipline_note: cfg.discipline_note,
        });
      }
      return dataResult({ tool: "board_coverage", boards, total_live_rows: boards.reduce((a, b) => a + (b.live_row_count || 0), 0), notice: NOTICE, as_of: new Date().toISOString() }, data);
    },
  },
};
