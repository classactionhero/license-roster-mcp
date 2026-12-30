#!/usr/bin/env python3
"""WRF v1 adapter for license-roster: converts this server's licenses[]
source shape (raw Socrata rows from TX TDLR, CO DORA, CT eLicense, or the
server's normalized record shape) into Watchlist Roster Format v1 rows.

Usage:
  python3 wrf_adapter.py                 # fetch 3 real records live, write wrf-sample.json
  python3 wrf_adapter.py licenses.json   # convert a licenses[] JSON file, print rows

The shared alerts worker consumes WRF rows produced here; its contract is
unchanged. WRF shares a format, never rosters: no customer data lives here.
"""
import json, os, sys, urllib.request, urllib.parse
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
EVENTS = ["expiry_30d", "discipline_new", "status_change"]
BOARD_REF = {"TX": "TX-TDLR", "CO": "CO-DORA", "CT": "CT-ELICENSE"}
AGENCY = {"TX": "Texas Department of Licensing and Regulation (TDLR)",
          "CO": "Colorado Department of Regulatory Agencies (DORA)",
          "CT": "Connecticut eLicense (multi-agency, incl. DCP and DPH)"}
DATASETS = {"TX": ("data.texas.gov", "7358-krk7"), "CO": ("data.colorado.gov", "7s5z-vewr"),
            "CT": ("data.ct.gov", "ngch-56tr")}

def parse_exp(board, raw):
    if not raw:
        return None, None
    try:
        if board == "TX":
            m, d, y = str(raw).split("/")
            dt = date(int(y), int(m), int(d))
        else:
            dt = date.fromisoformat(str(raw)[:10])
        return dt.isoformat(), (dt - date.today()).days
    except Exception:
        return None, None

def from_raw(board, r):
    """Raw Socrata row for one board -> WRF row."""
    if board == "TX":
        name = r.get("owner_name") or r.get("business_name")
        number, typ = r.get("license_number"), r.get("license_type")
        status, exp_raw = None, r.get("license_expiration_date_mmddccyy")
        discipline = None
    elif board == "CO":
        name = " ".join(x for x in [r.get("firstname"), r.get("middlename"), r.get("lastname")] if x) or r.get("entityname")
        number, typ = r.get("licensenumber"), r.get("licensetype")
        status, exp_raw = r.get("licensestatusdescription"), r.get("licenseexpirationdate")
        discipline = ({"program_action": r.get("programaction"), "case_number": r.get("casenumber"),
                       "effective_date": r.get("disciplineeffectivedate"),
                       "complete_date": r.get("disciplinecompletedate")} if r.get("programaction") else None)
    else:
        name = r.get("name") or r.get("businessname")
        number, typ = r.get("credentialnumber"), r.get("credential")
        status, exp_raw = r.get("status"), r.get("expirationdate")
        discipline = None
    exp, days = parse_exp(board, exp_raw)
    ref = f"license-roster:{BOARD_REF[board]}:{number}" if number else None
    return {
        "roster_id": None,
        "entity": {
            "kind": "license",
            "fleet_ref": ref,
            "display_name": name,
            "jurisdiction": board,
            "attributes": {"board": board, "agency": AGENCY[board], "license_number": number,
                           "license_type": typ, "status": status, "expiration_date": exp,
                           "days_to_expiry": days, "discipline": discipline},
        },
        "watch": {"events": list(EVENTS), "channels": ["webhook", "email"]},
    }

def convert(licenses):
    """licenses[] items: {board, ...raw fields} or a normalized record with fleet_ref."""
    out = []
    for item in licenses:
        if item.get("fleet_ref") and item.get("wrf_row"):
            out.append(item["wrf_row"])
        else:
            out.append(from_raw(item["board"], item))
    return out

def fetch_sample():
    samples = []
    queries = {"TX": {"license_number": "3418", "owner_name": "SMITH, PAUL DAN"},
               "CO": {"licensenumber": "19190", "lastname": "Aung"},
               "CT": {"credentialnumber": "13734"}}
    for board, params in queries.items():
        domain, ds = DATASETS[board]
        url = f"https://{domain}/resource/{ds}.json?" + urllib.parse.urlencode(params)
        req = urllib.request.Request(url, headers={"User-Agent": "license-roster-wrf-adapter/1.0"})
        with urllib.request.urlopen(req, timeout=90) as r:
            rows = json.loads(r.read())
        if rows:
            samples.append({"board": board, **rows[0]})
    return samples

if __name__ == "__main__":
    if len(sys.argv) > 1:
        with open(sys.argv[1]) as f:
            print(json.dumps(convert(json.load(f)), indent=2))
    else:
        rows = convert(fetch_sample())
        with open(os.path.join(HERE, "wrf-sample.json"), "w") as f:
            json.dump(rows, f, indent=2)
        print(f"wrote wrf-sample.json with {len(rows)} real WRF rows")
        for r in rows:
            print(" ", r["entity"]["fleet_ref"], "|", r["entity"]["display_name"])
