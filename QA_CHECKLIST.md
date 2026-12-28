# CoolOps AI — Manual QA Checklist (SOP §22)

Run through this list before recording the demo or presenting to judges.
Automated coverage: `npm test` (85 tests) — this document covers what only a human eye can catch.

## 1. Core demo workflow (90-second path)

| # | Step | Expected | Pass |
|---|------|----------|------|
| 1 | Open app (Phoenix default) | KPI strip populated · Zone D pre-selected · map centered on Phoenix | ☐ |
| 2 | Read data badge | `Demo Intelligence` or `FortyGuard Live` — matches banner text | ☐ |
| 3 | Click Zone D on map | ZoneDetail opens: score dial, `#1/N hottest`, ranking bars | ☐ |
| 4 | Select "Substation inspection" task | Risk preview shows Severe band (76–100) with factor trace | ☐ |
| 5 | Simulation panel → "Shift +4h" | Delta negative (improvement), risk band moves down | ☐ |
| 6 | Ask copilot safest-time question | Answer cites real window + score `/100` from engine | ☐ |

## 2. Empty & edge states

| # | Case | Expected | Pass |
|---|------|----------|------|
| 1 | Delete ALL tasks | TaskBoard empty state visible; copilot delay-question replies "board empty" guidance without fabricating scores | ☐ |
| 2 | Hour slider → 03:00 (pre-dawn) | All zones drop to low/moderate; alerts feed thins out; no crash | ☐ |
| 3 | Hour slider scrubbed fast | Debounced; no request storm in Network tab (deduped) | ☐ |
| 4 | Switch city Phoenix → Houston → NYC | Zones/codes change (A–F → K–P → R–W); suggested copilot questions follow the new codes; no stale markers | ☐ |

## 3. Extreme risk scenario

| # | Case | Expected | Pass |
|---|------|----------|------|
| 1 | Phoenix @ 14:00, Zone D task | Severe alert card first in feed; reschedule recommendation priority 1 | ☐ |
| 2 | Criticality = critical + severe | Protected-exposure protocol recommendation appears (cannot-postpone rule) | ☐ |

## 4. Missing / broken data

| # | Case | Expected | Pass |
|---|------|----------|------|
| 1 | No API key (`mock` mode) | Demo banner shows; everything works offline; badge amber | ☐ |
| 2 | Invalid API key | Graceful fallback to demo (auto mode) OR explicit error state (live mode); no white screen | ☐ |
| 3 | Backend unreachable | Same graceful behavior; console warns once, UI stays interactive | ☐ |

## 5. Presentation readiness

- [ ] Laptop at 1366×768 and 1920×1080 — layout holds, no clipped panels
- [ ] Dark command-center theme renders consistently (map tiles, charts)
- [ ] City Report button: disabled tooltip explains key requirement (no key) / generates PDF (with key)
- [ ] Refresh button spins during load and recovers cleanly after failure
- [ ] Live mode with key: map legend shows `stats_data · mean … · n=… tiles` line; ZoneDetail shows "Tile temperature distribution" chart (real API output)
- [ ] Thermal layer states are visible: "generating m:ss" chip with live elapsed counter while the job runs (official docs: may take minutes; measured 20–90 s); amber "unavailable + Retry" chip when it fails or budget is spent — never silently missing
