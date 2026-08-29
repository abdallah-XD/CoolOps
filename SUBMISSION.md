# CoolOps AI — Hackathon Submission Details

## 1. Project Title
**CoolOps AI**

## 2. One-Line Description (Max 140 chars)
**AI command center that converts FortyGuard hyperlocal heat data into real-time scheduling decisions for outdoor field crews — not just maps.**

---

## 3. Primary Track
**Track 1 — Resilient Cities & Infrastructure**

## 4. Secondary Tracks
- **Track 3 — Industrial & Enterprise**
- **Track 4 — Government & Environment**

---

## 5. Who This Is For
Field operations managers, municipal infrastructure teams, and safety officers who dispatch outdoor crews to high-risk urban environments — electrical substations, road maintenance corridors, industrial zones — and need a data-grounded answer before crews roll out, not a color-coded warning after they are already on site.

---

## 6. Where and When
- **Cities**: Phoenix AZ (primary), Houston TX, New York City NY
- **Zones**: 18 specialized operational zones (6 per city spanning dense core, commercial, transit hub, industrial, residential, and green cooling space)
- **Time Horizon**: Real-time observations + 12-hour predictive forecast horizon from FortyGuard API, at hourly resolution.
- **Demo Baseline**: Anchored to Phoenix, July peak summer at 14:00 local time.

---

## 7. How We Use FortyGuard
CoolOps AI integrates the FortyGuard Temperature API as its core intelligence layer across three endpoints:

1. **`POST /v1/heatmap`** — Fetches granular GeoJSON thermal tiles (13,000+ polygons per zone AOI), canvas-rendered on the interactive map with live `stats_data` (mean, σ, distribution).
2. **`POST /v1/env_params`** — Pulls real-time atmospheric indicators (heat index, wet-bulb temperature, AQI, solar irradiance) at zone centroids to feed the 7-factor risk engine.
3. **`POST /v1/heat_intelligence`** — Submits asynchronous intelligence jobs and polls `GET /v1/status/{activity_id}` for temporary signed PDF report downloads.

All API communication is routed through a secure server-side Node.js / Vite proxy; the `api-key` header is injected server-to-server and never reaches the client bundle.

---

## 8. Measured Operational Result
- **Baseline Worksite** (Zone D: South Phoenix Industrial, 13:00, heavy intensity, 3-person crew): **95/100 — Severe**
- **What-If Simulation** (Relocate to Zone F: Papago Park Preserve): **69/100 — High**
- **Net Impact**: **−26 points (−27% relative reduction)**, shifting the crew out of the critical shutdown band.
- **Engine Execution**: < 1 ms deterministic computation without LLM hallucinations.
