# CoolOps AI — Heat-Safe Field Operations Intelligence

<div align="center">

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-61dafb?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-5-646cff?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tests](https://github.com/abdallah-XD/CoolOps/actions/workflows/tests.yml/badge.svg)](https://github.com/abdallah-XD/CoolOps/actions/workflows/tests.yml)
[![License](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)](LICENSE)
[![FortyGuard](https://img.shields.io/badge/Powered%20by-FortyGuard%20API-ef4444?style=flat-square)](https://fortyguard.com)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-cool--ops--seven.vercel.app-10b981?style=flat-square&logo=vercel&logoColor=white)](https://cool-ops-seven.vercel.app/)

**Built for the FortyGuard Hackathon '26 — Track 1: Resilient Cities & Infrastructure**

*An AI command center that converts FortyGuard hyperlocal heat data into real-time scheduling decisions for outdoor field crews — not just maps.*

</div>

---

## 📋 Table of Contents

- [The Problem](#the-problem)
- [What It Does](#what-it-does)
- [Demo](#demo)
- [Architecture](#architecture)
- [How We Use the FortyGuard API](#how-we-use-the-fortyguard-api)
- [Real FortyGuard API Request & Response Example](#real-fortyguard-api-request--response-example)
- [Risk Engine — 7 Factors](#risk-engine--7-factors)
- [Quick Start](#quick-start)
- [Testing](#testing)
- [Key Features](#key-features)
- [Known Limitations & Roadmap](#known-limitations--roadmap)
- [Project Structure](#project-structure)
- [Hackathon Track](#hackathon-track)
- [Team](#team)
- [Live Demo](#live-demo)
- [License](#license)

---

## The Problem

**Extreme heat is one of the deadliest weather hazards there is, and the toll is rising.**

- 🇺🇸 **2,325 heat-related deaths** were recorded in the United States in 2023, the most since the data starts in 1999 ([study in JAMA, reported by CBS News](https://www.cbsnews.com/news/heat-related-deaths-american-medical-association/)).
- 🌍 The WHO puts the worldwide toll at about **489,000 heat-related deaths a year** between 2000 and 2019 ([WHO](https://www.who.int/news/item/25-07-2024-united-nations-secretary-general-calls-for-global-action-on-extreme-heat)).
- 📈 **2023, 2024 and 2025 were the three warmest years on record**, with 2024 the warmest ([WMO](https://wmo.int/media/press-release/wmo-confirms-2025-was-one-of-warmest-years-record)).

People who work outdoors carry much of that risk:
> Electricians. Road crews. Utility technicians. Construction workers.
> People doing the essential work that keeps our cities running — under direct sun, for hours at a time.

**Many of these deaths can be prevented by moving the work to a safer hour or place.**

---

The problem isn't that managers don't care. They do.

The problem is that every morning, they make **life-or-death scheduling decisions** using a consumer weather app that shows **one number for an entire city.**

That one number cannot answer the question that actually matters at 6 AM:

> *"Can we safely send **this crew**, to **this zone**, at **this hour** — or do we need to reschedule?"*

Every tool that exists today stops at visualization. They show you a colored map and leave you to guess.

**CoolOps AI doesn't guess. It makes the decision — with a fully auditable, data-grounded score for every task, every zone, every hour.**

---

## What It Does

CoolOps AI is a real-time command center that converts FortyGuard hyperlocal temperature intelligence into **actionable operational decisions** for field teams:

| Question | CoolOps Answer |
|---|---|
| What is the risk for this task, zone, and hour? | **0–100 risk score**, deterministic, auditable |
| When is the safest window today? | **Safer-window engine** scans 24h hourly slots |
| What if we shift 4 hours? Cut duration? Move zones? | **5 what-if scenarios**, computed in < 1 ms |
| Which zones are in the critical heat band right now? | **Live alert feed**, severity-graded |

Every answer is grounded in live [FortyGuard](https://fortyguard.com) hyperlocal temperature data — not a language model making things up.

### Key Result (Measured in Live Data)
> Zone D (South Phoenix Industrial) at 13:00 → **95/100 Severe**  
> Move crew to Zone F (Papago Park) → **69/100 High** — **−26 points, −27% relative reduction**

---

## Demo

| City | Peak Signal | Zones |
|------|------------|-------|
| **Phoenix, AZ** | Extreme dry heat · Zone D peak ~46.7°C at 14:00 | 6 (A–F) |
| **Houston, TX** | Humid subtropical · high heat-index stress | 6 (K–P) |
| **New York City, NY** | Dense urban heat island | 6 (R–W) |

### 90-Second Demo Script

| Time | Action | What to Show |
|------|--------|-------------|
| 0:00–0:15 | Open dashboard | Header data-source badge · Phoenix 14:00 · thermal map |
| 0:15–0:35 | Click Zone D (South Phoenix Industrial) | 46.7°C / feels-like 48.5°C · 24h area chart |
| 0:35–0:55 | Task Board → "Electrical Substation Inspection" | **Score 95/100 — Severe** · 7-factor breakdown |
| 0:55–1:10 | Simulation → "Move to coolest zone" | **69/100 (−26 pts) · Severe → High** |
| 1:10–1:25 | Copilot: *"Safest time for Zone D work today?"* | Engine-grounded answer with hour curve |
| 1:25–1:30 | Alerts Feed | Critical alert Zone D · Warning Zone C |

---

## Architecture

```
  FortyGuard Temperature API (api.fortyguard.com)
  ┌──────────────────────────────────────────────┐
  │  POST /v1/heatmap      → GeoJSON thermal     │
  │                           tiles (13k+/zone)  │
  │  POST /v1/env_params   → heat index, AQI,    │
  │                           solar irradiance   │
  │  POST /v1/heat_intelligence → async PDF      │
  │                               intel report   │
  └──────────────────┬───────────────────────────┘
                     │  api-key injected server-side
                     │  (Vite proxy — no key in browser)
                     ▼
         ┌───────────────────────────┐
         │  fortyguard/ services     │
         │  heatmapService.ts        │
         │  envParamsService.ts      │
         │  reportService.ts         │
         └──────────────┬────────────┘
                        │  graceful fallback on any error
                        ▼
         ┌───────────────────────────┐
         │  mock/mockProvider.ts     │
         │  Deterministic diurnal    │
         │  curves — demo never      │
         │  breaks without a key     │
         └──────────────┬────────────┘
                        │
  ┌─────────────────────▼──────────────────────────────┐
  │                Domain Engine Layer                  │
  │  riskEngine.ts          7-factor weighted 0–100     │
  │  schedulingEngine.ts    Safer-window finder         │
  │  recommendationEngine.ts  7 operational rules       │
  │  scenarioEngine.ts      What-if simulator           │
  └─────────────────────┬──────────────────────────────┘
                        │
  ┌─────────────────────▼──────────────────────────────┐
  │                Copilot Engine                       │
  │  Intent detection + structured answer builder      │
  │  Deterministic — every answer grounded in engine   │
  └─────────────────────┬──────────────────────────────┘
                        │
  ┌─────────────────────▼──────────────────────────────┐
  │                React UI (Vite)                      │
  │  Header · KPI Strip · Heat Map · Zone Detail        │
  │  Task Board · Simulation Panel · Copilot · Alerts  │
  └────────────────────────────────────────────────────┘
```

---

## How We Use the FortyGuard API

### `POST /v1/heatmap`
Fetches real thermal GeoJSON tiles for each zone AOI (≤ 10 mi²). The response returns thousands of granular polygon tiles that we:
- **Canvas-render** on the interactive Leaflet map (hardware-accelerated, chunked `requestAnimationFrame` batching — 500 polygons/frame)
- **Normalize** via `normalizeHeatmapResult()` to extract `stats_data` (mean, σ, distribution) for the map legend and zone detail panel
- **Anchor** the 7-factor risk score using live `feelsLikeC` from the observation

All 6 zones per city load progressively with a staggered request pipeline (800ms between submissions) to respect API rate limits. The selected zone always goes first.

### `POST /v1/env_params`
Fetches heat index, AQI, solar irradiance, and wet-bulb temperature at the zone centroid. These enrich the `ZoneHeatSnapshot` with real atmospheric context beyond raw temperature.

### `POST /v1/heat_intelligence` *(async — PDF report)*
Submits an async heat intelligence job. `reportService.ts` polls `GET /v1/status/{activity_id}` with a 3-minute bounded timeout and extracts the temporary `download_link` from the completed result.

### Security Architecture
- `FORTYGUARD_API_KEY` is **server-side only** — never compiled into the browser bundle
- Vite dev proxy (`vite.config.ts`) injects the `api-key` header server-to-server
- Browser receives only a compile-time boolean `__VITE_HAS_API_KEY__`
- The Vercel function in `app/api/fortyguard.js` forwards only the four calls the app makes
- **Credit-disciplined**: 30-minute response caching + in-flight deduplication + bounded polling
- `CreditGuard` module enforces a daily submission ceiling (20 heatmap jobs / 140 env calls) with localStorage persistence and automatic daily auto-refill

### Real FortyGuard API Request & Response Example

#### 1. Environmental Parameters (`POST /v1/env_params`)

**Request:**
```http
POST https://api.fortyguard.com/v1/env_params
Content-Type: application/json
api-key: [REDACTED_SERVER_SIDE]

{
  "location": {
    "latitude": 33.3946,
    "longitude": -112.0740
  },
  "date_time": {
    "start_date": "2026-08-29",
    "start_time": "14:00",
    "filter_type": 1
  }
}
```

**Response (200 OK):**
```json
{
  "status": "success",
  "data": {
    "temperature": 43.8,
    "feels_like": 46.7,
    "heat_index": 48.5,
    "wet_bulb_temperature": 24.2,
    "air_quality_index": 58,
    "solar_irradiance": 942.0,
    "risk_level": "Severe",
    "timestamp": "2026-08-29T14:00:00Z"
  }
}
```

#### 2. Thermal Tile Matrix (`POST /v1/heatmap`)

**Request Payload:**
```json
{
  "polygon_aoi": {
    "type": "FeatureCollection",
    "features": [{
      "type": "Feature",
      "geometry": {
        "type": "Polygon",
        "coordinates": [[
          [-112.100, 33.370],
          [-112.048, 33.370],
          [-112.048, 33.419],
          [-112.100, 33.419],
          [-112.100, 33.370]
        ]]
      }
    }]
  },
  "date_time": {
    "start_date": "2026-08-29",
    "start_time": "14:00",
    "filter_type": 1
  },
  "granularity": 60,
  "analytic_type": "tcm"
}
```

**Response (from `GET /v1/status/{activity_id}` on job completion):**
```json
{
  "activity_id": "8a1f0e95-5339-4e79-b7cf-4ea84c00996f",
  "status": "COMPLETED",
  "data": {
    "stats_data": {
      "mean": 43.6,
      "sigma": 1.4,
      "min": 39.8,
      "max": 47.1,
      "n_cells": 13420
    },
    "geojson": {
      "type": "FeatureCollection",
      "features": [
        {
          "type": "Feature",
          "geometry": { "type": "Polygon", "coordinates": [...] },
          "properties": { "avgTemp": 46.2 }
        }
      ]
    }
  }
}
```

---

## Risk Engine — 7 Factors

| Factor | Weight | Source |
|--------|--------|--------|
| Temperature severity | 38% | FortyGuard `feelsLikeC` + hourly curve |
| FortyGuard risk level | 24% | API `risk_level` classification |
| Diurnal hour exposure | 14% | Hour curve (peak 14:00) |
| Task duration burden | 12% | Duration curve (minutes → 0–100) |
| Physical intensity | 12% | Task metadata (light / moderate / heavy) |
| Land type sensitivity | ±0–6 pts | Zone metadata (industrial +6, green_space −5…) |
| Team size vulnerability | +0–8 pts | Task metadata (small crew = reduced rotation) |

**Score bands:** Low (0–30) · Moderate (31–55) · High (56–75) · **Severe (76–100)**

---

## Quick Start

### Prerequisites
- Node.js 18+
- A [FortyGuard API key](https://dashboard.fortyguard.com) *(optional — app runs in Demo Mode without one)*

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/abdallah-XD/CoolOps.git
cd CoolOps/app

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
```

Edit `app/.env`:
```env
VITE_DATA_MODE=auto              # auto | live | mock
FORTYGUARD_API_KEY=your_key_here # Server-side only — no VITE_ prefix
```

> **Security note:** The key intentionally has **no** `VITE_` prefix — anything with that prefix is compiled into the browser bundle. `FORTYGUARD_API_KEY` stays in the Node.js dev proxy, which injects the `api-key` header server-to-server. The browser only ever receives a boolean "key configured" flag.

```bash
# 4. Run
npm run dev
# → http://localhost:5173
```

Without an API key, the app runs in **Demo Mode** — a deterministic mock using calibrated diurnal temperature curves for each city. The UI badge shows the current data mode at all times.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18 + TypeScript |
| Build | Vite 5 |
| Map | Leaflet + react-leaflet (Canvas renderer for 13k+ tiles) |
| Charts | Recharts |
| Styling | Tailwind CSS v3 |
| Icons | Lucide React |
| Heat Data | FortyGuard Temperature API |
| Testing | Vitest |

---

## Testing

```bash
cd app
npm test          # 85 unit tests
npx tsc --noEmit  # TypeScript strict check — zero errors
```

```
✓ src/domain/riskEngine.test.ts                (13 tests)
✓ src/domain/recommendationEngine.test.ts       (7 tests)
✓ src/domain/schedulingEngine.test.ts          (13 tests)
✓ src/services/fortyguard/heatmapService.test.ts (19 tests)
✓ src/services/fortyguard/adapters.test.ts     (15 tests)
✓ src/services/heatService.test.ts              (3 tests)
✓ src/ai/copilotEngine.test.ts                  (8 tests)
✓ api/fortyguard.test.js                        (7 tests)

Test Files  8 passed (8)
     Tests  85 passed (85)
```

---

## Key Features

### 🌡️ Live Thermal Map
- Real GeoJSON thermal tiles from FortyGuard `/v1/heatmap` — canvas-rendered at 60 FPS
- 13,000+ polygon tiles per zone request, rendered via Leaflet Canvas with `requestAnimationFrame` chunking
- Live `stats_data` (mean temperature, σ, distribution) surfaced in map legend and zone panel
- Shared canvas renderer across all zones — hover temperature works on every zone, not just the last loaded
- Graceful fallback to deterministic demo data on any API error

### ⚡ 7-Factor Risk Engine
- Deterministic 0–100 score per task × zone × hour combination
- Transparent factor breakdown visible in Task Planner
- Pure function — same input → same score, always. No LLM in the scoring loop.

### 🔬 What-If Simulation
Five scenario types with before/after comparison, computed in < 1 ms:
- **Shift start time** (±2h, ±4h)
- **Cut duration 50%**
- **Move to coolest available zone** — highest-impact *(Zone D → Zone F: −26 pts)*
- **Split into 2 windows**
- **Add a team member**

### 🤖 AI Copilot
- 7 operational intents: risk assessment, scheduling, zone comparison, crew guidance, scenario simulation, what-if, alert summary
- Answers are built from the engine's own output by fixed rules, not written by a language model
- Auto-populates contextual answer on mount for the selected task

### 🔔 Alerts Feed
- Automatic severity-graded alerts from zone + task analysis
- Critical → Warning → Caution ranking with action guidance
- Click any alert to select its zone on the map

---

## Known Limitations & Roadmap

### What Doesn't Work Yet / Current Boundaries
1. **Geographic Coverage**: Currently configured for 3 flagship U.S. metropolitan regions (Phoenix, Houston, NYC) across 18 specialized operational zones. Global city expansion is gated by FortyGuard API regional coverage.
2. **Async PDF Report Latency**: The `/v1/heat_intelligence` endpoint triggers a heavy server-side calculation on FortyGuard infrastructure taking 60–120s; polling is bounded to 3 minutes before prompting user retry.
3. **Forecast Horizon**: Real-time forecasts are constrained to +12 hours ahead based on FortyGuard API specifications. Multi-day 7-day predictive dispatch is on our roadmap.
4. **Offline Mobile Dispatch**: Current version is an operational web command center; native offline mobile sync for field technicians is planned for v2.

---

## Project Structure

```
coolops-ai/
├── app/                     # Vite + React application
│   ├── src/
│   │   ├── ai/              # Copilot engine — intent detection + answer builder
│   │   ├── components/      # React UI components
│   │   │   ├── layout/      # Header, KPI Strip
│   │   │   └── map/         # HeatMap, ZoneDetail, ZonePanel
│   │   ├── config/          # City & zone catalog (3 cities × 6 zones)
│   │   ├── domain/          # Core engines — risk, scheduling, scenario
│   │   ├── mock/            # Demo data provider (deterministic diurnal curves)
│   │   ├── services/
│   │   │   └── fortyguard/  # API clients + normalizers + CreditGuard
│   │   └── store/           # AppContext — global state
│   ├── .env.example         # Environment template (copy to .env)
│   └── vite.config.ts       # Dev proxy — API key injection
├── README.md
├── PITCH.md                 # 90-second pitch narrative
├── SUBMISSION.md            # Hackathon written summary
└── LICENSE
```

---

## Hackathon Track

**Primary: Track 1 — Resilient Cities & Infrastructure**  
**Secondary: Track 3 — Industrial & Enterprise · Track 4 — Government & Environment**

*Demonstrates: real-time operational AI · hyperlocal FortyGuard climate intelligence · actionable decision support for field teams dispatching outdoor crews to extreme-heat urban environments*

---

## Documentation

| Doc | Purpose |
|-----|---------|
| [PITCH.md](PITCH.md) | 90-second pitch narrative for judges |
| [SUBMISSION.md](SUBMISSION.md) | One-line description + written project summary |

---

## Team

| Name | Role | GitHub |
|------|------|--------|
| **Abdallah Abdelqader El-Mallah** | Lead Developer & Architect | [@abdallah-XD](https://github.com/abdallah-XD) |
| **Seif Eldein Ayman** | Developer & Researcher | [@Seif-Ayman1](https://github.com/Seif-Ayman1) |

---

## Live Demo

🔗 **[https://cool-ops-seven.vercel.app/](https://cool-ops-seven.vercel.app/)**

> Open in a private/incognito window — no login required.

---

## License

MIT — See [LICENSE](LICENSE)

---

<div align="center">

*Powered by [FortyGuard Temperature API](https://fortyguard.com)*

</div>
