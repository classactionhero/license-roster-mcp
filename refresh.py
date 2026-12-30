#!/usr/bin/env python3
"""Probe all boards live via Socrata: row counts, max dates, sample.
Writes freshness.json and appends refresh.log. No keys needed."""
import json, os, time, urllib.request, urllib.parse
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
BOARDS = {
    "TX": {"domain": "data.texas.gov", "id": "7358-krk7", "label": "Texas TDLR, All Licenses",
           "exp_field": "license_expiration_date_mmddccyy"},
    "CO": {"domain": "data.colorado.gov", "id": "7s5z-vewr", "label": "Colorado DORA, Professional and Occupational Licenses",
           "exp_field": "licenseexpirationdate"},
    "CT": {"domain": "data.ct.gov", "id": "ngch-56tr", "label": "Connecticut eLicense, State Licenses and Credentials",
           "exp_field": "expirationdate"},
}

def get(url, timeout=120):
    req = urllib.request.Request(url, headers={"User-Agent": "license-roster-mcp-refresh/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode())

def probe(board, cfg):
    base = f"https://{cfg['domain']}/resource/{cfg['id']}.json"
    out = {"board": board, "label": cfg["label"], "domain": cfg["domain"], "dataset_id": cfg["id"],
           "api": base, "probed_at": datetime.now(timezone.utc).isoformat()}
    try:
        rows = get(base + "?" + urllib.parse.urlencode({"$select": "count(*) as n"}))
        out["row_count"] = int(rows[0]["n"]) if rows else None
    except Exception as e:
        out["row_count"] = None; out["count_error"] = str(e)[:200]
    try:
        rows = get(base + "?" + urllib.parse.urlencode({"$select": f"max({cfg['exp_field']}) as mx"}))
        out["max_expiration_raw"] = rows[0].get("mx") if rows else None
    except Exception as e:
        out["max_expiration_error"] = str(e)[:200]
    try:
        rows = get(base + "?" + urllib.parse.urlencode({"$limit": "1"}))
        out["sample_fields"] = sorted(rows[0].keys()) if rows else []
    except Exception as e:
        out["sample_error"] = str(e)[:200]
    return out

def main():
    results = {}
    for b, cfg in BOARDS.items():
        t0 = time.time()
        results[b] = probe(b, cfg)
        results[b]["probe_seconds"] = round(time.time() - t0, 1)
        print(b, results[b].get("row_count"), results[b].get("max_expiration_raw"), flush=True)
    doc = {"generated_at": datetime.now(timezone.utc).isoformat(),
           "method": "Live Socrata probes (count(*) and max expiration) from refresh.py",
           "boards": results}
    with open(os.path.join(HERE, "freshness.json"), "w") as f:
        json.dump(doc, f, indent=2)
    with open(os.path.join(HERE, "refresh.log"), "a") as f:
        f.write(f"{doc['generated_at']} " + " ".join(
            f"{b}={r.get('row_count')}" for b, r in results.items()) + "\n")
    print("wrote freshness.json")

if __name__ == "__main__":
    main()
