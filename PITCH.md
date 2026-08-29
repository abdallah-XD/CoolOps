# CoolOps AI — Pitch Summary

**Heat-Safe Operations Intelligence · FortyGuard Hackathon '26 — Resilient Cities & Infrastructure**

---

## The Problem (30 seconds)

Extreme heat kills more people annually than hurricanes, floods and tornadoes combined — and it kills workers first. In Phoenix, outdoor crews face 43°C+ afternoons while operations managers schedule them with… a weather app built for consumers.

Every existing "heat solution" stops at visualization: a map, a color, a warning. None of them answer the only question that matters at 6 AM when the day is planned:

> **"Can we safely send this crew, to this zone, at this hour — or should we move it?"**

---

## The Solution (30 seconds)

**CoolOps AI is an operational copilot that converts hyperlocal temperature intelligence into scheduling decisions.**

- **Live heat intelligence** — real thermal GeoJSON tiles from the [FortyGuard Temperature API](https://fortyguard.com), rendered as an interactive command-center map for Phoenix, Houston and New York.
- **Deterministic 7-factor risk engine** — every task × zone × hour combination gets a transparent 0–100 score with a full factor trace. No black box. Same inputs, same score, always. *Demo: Electrical Substation Inspection at Zone D scores **95/100 — Severe**.*
- **What-if simulation** — shift the start time, split the job, move zones, resize crews: see the risk delta in milliseconds *before* committing. *Best scenario: move crew to Zone F (Papago Park) → **69/100 — High** (−26 pts, Severe → High band change).*
- **Grounded AI copilot** — natural-language answers computed from engine output only. It cannot invent data, because every sentence cites engine facts.
- **Official Heat Intelligence reports** — one click generates a multi-dimensional PDF analysis via FortyGuard's `heat_intelligence` endpoint.

The demo never breaks: without an API key the system runs on calibrated deterministic diurnal curves, clearly badged as demo intelligence.

---

## Why It Wins (30 seconds)

1. **It changes decisions, not just dashboards.** The core thesis: temperature data is only valuable when it changes an operational decision. Every feature ends in an action: reschedule, split, reroute, reinforce.
2. **Engineering judges get transparency.** Deterministic scoring (38% temperature severity, 24% API risk classification, 14% hour exposure, 12% duration, 12% intensity + bounded land-type and team modifiers). **78 unit tests** across 7 files, all passing. Layered architecture, graceful degradation everywhere. Measured outcome: **95 → 69, −26 pts, Severe → High** — reproducible in < 1 ms.
3. **Product judges get a deployable system.** This is not a chatbot wrapper — it's a command center a municipal operations team could pilot tomorrow: task board, planner, alerts feed, audit-ready factor traces.
4. **Real API integration done right.** Async job submission → bounded status polling → GeoJSON normalization for 13k+ tiles with canvas rendering; credit-disciplined caching/deduplication; API key never touches the browser.

---

## One-Line Narrative

> Weather apps tell you it's hot. **CoolOps tells you what to do about it — at 6 AM, before the crew rolls out.**
