# GOLDEN, License Roster Monitoring MCP

All cases use REAL licensees fetched live from the board datasets on 2026-12-28 (probes recorded during preflight). Expected verdicts are relative to 2026-12-28. `calls.json` mirrors these cases for the chassis verifier.

## G1. VALID license by number (CO)
- Call: check_license {board: "CO", license_number: "373", name: "Pitts"}
- Real record: Jacquelyn Monique Pitts, OTA (Occupational Therapy Assistant), Broomfield CO, status Active, expires 2028-12-31.
- Expected: verdict VALID, matched record with expiration_date 2028-12-31, plus fleet_ref license-roster:CO-DORA:373 and a ready wrf_row.
- Note: the bare number 373 without the name returns AMBIGUOUS on CO too (numbers repeat across DORA license types, verified live at first verify run). The name disambiguates, exactly as designed.

## G2. Name search hit (CT)
- Call: check_license {board: "CT", name: "Samantha Wilson", license_number: "13734"}
- Real record: SAMANTHA G WILSON, Emergency Medical Technician, credential 13734 (full code 70.013734), status ACTIVE / CURRENT, expires 2027-03-31.
- Expected: verdict VALID, one matched record. (Name alone returns AMBIGUOUS: Connecticut holds several credentials under that name, verified live.)

## G3. EXPIRED record (CO)
- Call: check_license {board: "CO", license_number: "6005522"}
- Real record: Amanda B Hauck, COS (cosmetology), status Expired, expired 2025-04-30.
- Expected: verdict EXPIRED.

## G4. Roster batch of 5, mixed verdicts (the product case)
- Call: roster_check with members:
  1. {board: "CO", license_number: "373", name: "Pitts"}: VALID (expires 2028-12-31)
  2. {board: "CO", license_number: "6005522", name: "Hauck"}: EXPIRED (2025-04-30)
  3. {board: "CO", license_number: "19957", name: "Lehman"}: EXPIRING (Nolan Lehman, PHATP, expires 2026-12-30, 2 days left at build date)
  4. {board: "CO", license_number: "19190", name: "Aung"}: DISCIPLINED (Myo Zan Aung, PHA pharmacist, program action Administrative Fine, case 2012-6246, effective 10/23/2012; license itself Active to 2027-10-31)
  5. {board: "CT", license_number: "999999999", name: "Zzznonexistent Person"}: NOT_FOUND
- Expected: summary counts first (total 5, one of each verdict), per-member verdicts as above, needs_attention 4.

## G5. Expiring-soon alert list (CO)
- Call: expiring_soon {board: "CO", days: 30, limit: 10}
- Real records in window at build date include Nolan Lehman (PHATP 19957, 2026-12-30), Abigail Yara (MT 19641, 2026-12-31), Wendy Woods (MT 14497, 2026-12-31), Melody Michel (MT 2575, 2026-12-31), Marcia Zipkin (MT 8502, 2026-12-31).
- Expected: non-empty list, soonest first, every row with days_to_expiry between 0 and 30.

## G6. NOT_FOUND case (TX)
- Call: check_license {board: "TX", license_number: "999999999"}
- Expected: verdict NOT_FOUND, matched false, record null.

## G7. Discipline case (CO) plus the honest no-field boards
- Call: discipline_search {board: "CO", license_number: "19190"}
- Expected: discipline_data_available true, one record with discipline.program_action "Administrative Fine", case_number "2012-6246".
- Companion truth (checked in the same tool on TX and CT): discipline_data_available false with the board note that the dataset carries no discipline field, never an implied clean record.

## G8. Ambiguity is flagged, never silently matched (TX)
- Call: check_license {board: "TX", license_number: "3418"}
- Real data: number 3418 maps to at least three distinct holders across license types (A/C Technician SMITH, PAUL DAN; Master Electrician PICKARD, RICKY L; Tow Truck Operator AYALA, RICHARD G).
- Expected: verdict AMBIGUOUS with candidates listed. Adding name "Smith" resolves to the A/C Technician record (VALID, expires 08/24/2027).

## G10. WRF cross-kind roster (fleet addition, 2026-12-28)
- Call A: add_to_roster {fleet_ref: "license-roster:CO-DORA:19190"}
- Expected A: AMBIGUOUS with candidate wrf_rows, because CO numbers are per-type sequences and 19190 maps to many holders (verified live: 14 rows, 11 distinct people). One candidate is Myo Zan Aung (PHA) with verdict DISCIPLINED and watch events [expiry_30d, discipline_new, status_change]. A bare fleet_ref never silently picks one person; the stored WRF row's display_name and attributes.license_type are the disambiguators, which Call B proves.
- Call B: check_roster {roster: [ {entity: {fleet_ref: "license-roster:CO-DORA:19190", display_name: "Myo Zan Aung", kind: "license", attributes: {license_type: "PHA"}}}, {entity: {fleet_ref: "license-roster:CT-ELICENSE:70.013734", display_name: "Samantha Wilson", kind: "license", attributes: {license_type: "Emergency Medical Technician"}}}, "restaurant-risk:NYC:40362758", "childcare:TX:123456" ]}
- Expected B: summary counts first; the two licenses get real verdicts (DISCIPLINED for Aung; VALID for Wilson EMT, full credential code 70.013734, expires 2027-03-31); the restaurant-risk row returns FOREIGN_REF naming the restaurant-risk MCP server; the childcare row returns FOREIGN_REF naming the childcare MCP server. Nothing dropped.
- Call C: add_to_roster {fleet_ref: "restaurant-risk:NYC:40362758"} returns a clean error naming the restaurant-risk MCP server.

## G9. Board coverage
- Call: board_coverage {}
- Expected: three boards with dataset ids, live row counts (TX 1,009,977, CO 1,625,268, CT 2,693,269, all measured at build), cadence, and discipline availability flags (CO true, TX and CT false).
