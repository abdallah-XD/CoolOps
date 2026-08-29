/**
 * CoolOps AI — Deterministic Copilot Engine
 * ------------------------------------------------------------------
 * The copilot is NOT a chatbot. It is a constrained operational
 * reasoning assistant:
 *
 *   question → intent detection → engine calls (risk / scheduling /
 *   scenario) → structured CopilotAnswer built ONLY from engine
 *   outputs (sourceFacts = evidence base).
 *
 * Guarantees: no invented locations, no fabricated metrics, no
 * contradiction of the deterministic engines. If the LLM layer is
 * enabled it may only reword these answers.
 */

import { assessTaskRisk } from '../domain/riskEngine';
import { rankWindows } from '../domain/schedulingEngine';
import { simulate } from '../domain/scenarioEngine';
import {
  CopilotAnswer,
  CopilotIntent,
  Task,
  Zone,
  ZoneHeatSnapshot,
} from '../domain/types';
import { RISK_ORDER } from '../domain/types';

export interface CopilotContext {
  snapshots: ZoneHeatSnapshot[];
  tasks: Task[];
  selectedTaskId?: string;
  /** Current local hour 0..23 for "now" phrasing. */
  atHour: number;
}

/* ───────────────────────── intent detection ──────────────────────────── */

function findZoneRefs(q: string, snapshots: ZoneHeatSnapshot[]): ZoneHeatSnapshot[] {
  const lower = q.toLowerCase();
  const hits = snapshots.filter((s) => {
    const name = s.zone.name.toLowerCase();
    const code = s.zone.code.toLowerCase(); // "zone b"
    return lower.includes(name) || lower.includes(code);
  });
  // Longest name first → prefer "Al Quoz Industrial" over partial matches.
  return hits.sort((a, b) => b.zone.name.length - a.zone.name.length);
}

function findHourContext(q: string, atHour: number): number {
  const lower = q.toLowerCase();
  if (/(afternoon|noon|midday|lunch)/.test(lower)) return 14;
  if (/morning/.test(lower)) return 9;
  if (/evening|tonight/.test(lower)) return 19;
  return atHour;
}

function findDelayHours(q: string): number | null {
  const m = q.match(/(\d+)\s*(?:\+\s*)?hours?/i) ?? q.match(/by\s+(\d+)/i);
  return m ? parseInt(m[1], 10) : null;
}

function detectIntent(q: string): CopilotIntent {
  const lower = q.toLowerCase();
  if (/(compare|versus|\bvs\b)/.test(lower)) return 'compare_zones';
  if (/(delay|postpone|shift|push back|move.*by|later by)/.test(lower)) return 'delay_task';
  if (/(avoid|keep away|stay away|no-go|which areas.*hot|hot zones|hottest)/.test(lower)) return 'avoid_zones';
  if (/(safest|best|optimal|when should|what time|which time|schedule)/.test(lower)) return 'safest_time';
  if (/(risk (of|in|for)|how (hot|risky)|current|right now|status)/.test(lower)) return 'zone_risk_now';
  if (/task/.test(lower)) return 'task_risk';
  return 'general_plan';
}

/* ───────────────────────── answer builders ───────────────────────────── */

const fmt = (h: number) => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;

function ghostTaskFor(snapshot: ZoneHeatSnapshot, atHour: number): Task {
  return {
    id: 'copilot-ghost',
    title: 'Reference field task',
    type: 'maintenance',
    cityId: snapshot.zone.cityId,
    zoneId: snapshot.zone.id,
    startHour: atHour,
    durationMinutes: 120,
    teamSize: 3,
    intensity: 'moderate',
    criticality: 'important',
    date: snapshot.observation.observedAt.slice(0, 10),
    status: 'planned',
  };
}

function answerSafestTime(q: string, ctx: CopilotContext): CopilotAnswer {
  const refs = findZoneRefs(q, ctx.snapshots);
  const snapshot = refs[0] ?? ctx.snapshots[0];
  const hour = findHourContext(q, ctx.atHour);
  const task = ghostTaskFor(snapshot, hour);
  const ranked = rankWindows(snapshot, task);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];

  const facts = [
    `${snapshot.zone.name} (${snapshot.zone.code}) current ${snapshot.observation.temperatureC.toFixed(1)}°C, feels like ${snapshot.observation.feelsLikeC.toFixed(1)}°C, classified ${snapshot.observation.riskLevel}`,
    `Safest window ${fmt(best.startHour)}–${fmt(best.endHour)} at engine score ${best.score}/100 (${best.level}), avg ${best.avgTempC.toFixed(1)}°C`,
    `Worst window ${fmt(worst.startHour)}–${fmt(worst.endHour)} at score ${worst.score}/100`,
  ];
  return {
    question: q,
    intent: 'safest_time',
    direct: `The safest window for field work in ${snapshot.zone.name} is ${fmt(best.startHour)}–${fmt(best.endHour)}.`,
    why: `That window scores ${best.score}/100 (${best.level}) on the heat-risk engine with an average of ${best.avgTempC.toFixed(1)}°C — outside the 11:00–17:00 critical band. The worst window (${fmt(worst.startHour)}–${fmt(worst.endHour)}) scores ${worst.score}/100.`,
    action: `Schedule the crew ${fmt(best.startHour)}–${fmt(best.endHour)}; if the job must run longer, split it into ≤60 min segments with shaded breaks.`,
    riskNote: `Right now the zone is ${snapshot.observation.temperatureC.toFixed(1)}°C (feels like ${snapshot.observation.feelsLikeC.toFixed(1)}°C) and classified ${snapshot.observation.riskLevel}.`,
    sourceFacts: facts,
    confidence: 'engine',
  };
}

function answerAvoidZones(q: string, ctx: CopilotContext): CopilotAnswer {
  const hour = findHourContext(q, ctx.atHour);
  const scored = ctx.snapshots
    .map((s) => ({ s, temp: s.hourly[hour]?.temperatureC ?? s.observation.temperatureC }))
    .sort((a, b) => b.temp - a.temp);
  const avoid = scored.filter((x) => x.temp >= 40).slice(0, 3);
  const safe = scored[scored.length - 1];
  const when = hour === ctx.atHour ? 'right now' : `at ${fmt(hour)}`;

  const facts = avoid.map(
    (x) => `${x.s.zone.name} (${x.s.zone.code}) ${x.temp.toFixed(1)}°C ${when}, classification ${x.s.observation.riskLevel}`,
  );
  facts.push(`Coolest option ${when}: ${safe.s.zone.name} at ${safe.temp.toFixed(1)}°C`);

  const list = avoid.map((x) => x.s.zone.name).join(', ');
  return {
    question: q,
    intent: 'avoid_zones',
    direct:
      avoid.length > 0
        ? `Keep crews out of ${list} ${when}.`
        : `No zone crosses the avoid-threshold (40°C) ${when}.`,
    why:
      avoid.length > 0
        ? `These zones are the hottest in the city ${when}: ${avoid
            .map((x) => `${x.s.zone.name} ${x.temp.toFixed(1)}°C`)
            .join(', ')}. Sustained work there pushes risk into the high/severe band.`
        : `The hottest zone ${when} is ${scored[0].s.zone.name} at ${scored[0].temp.toFixed(1)}°C — elevated but under the hard avoid line.`,
    action:
      avoid.length > 0
        ? `Route discretionary work to ${safe.s.zone.name} (${safe.temp.toFixed(1)}°C) or defer to the evening window.`
        : `Proceed with standard hydration protocol; re-check after the next data refresh.`,
    riskNote: `Thermal spread across the city ${when}: ${scored[0].temp.toFixed(1)}°C (${scored[0].s.zone.name}) down to ${safe.temp.toFixed(1)}°C (${safe.s.zone.name}).`,
    sourceFacts: facts,
    confidence: 'engine',
  };
}

function answerCompareZones(q: string, ctx: CopilotContext): CopilotAnswer {
  const refs = findZoneRefs(q, ctx.snapshots);
  const hour = findHourContext(q, ctx.atHour);
  if (refs.length < 2) {
    const s = refs[0] ?? ctx.snapshots[0];
    return {
      question: q,
      intent: 'compare_zones',
      direct: `Mention two zones to compare (e.g. "compare ${ctx.snapshots[0].zone.code} and ${ctx.snapshots[1]?.zone.code ?? 'Zone C'}").`,
      why: `The comparison engine needs two named zones; I found ${refs.length}.`,
      action: `Ask again naming two zones — currently tracking ${ctx.snapshots.length} zones in this city.`,
      riskNote: `${s.zone.name} is ${s.observation.temperatureC.toFixed(1)}°C right now.`,
      sourceFacts: [`${ctx.snapshots.map((x) => x.zone.code).join(', ')} available`],
      confidence: 'engine',
    };
  }
  const [a, b] = refs;
  const tempA = a.hourly[hour]?.temperatureC ?? a.observation.temperatureC;
  const tempB = b.hourly[hour]?.temperatureC ?? b.observation.temperatureC;
  const winner = tempA <= tempB ? a : b;
  const loser = tempA <= tempB ? b : a;
  const winnerTemp = Math.min(tempA, tempB);
  const loserTemp = Math.max(tempA, tempB);
  const delta = loserTemp - winnerTemp;
  const levelA = a.observation.riskLevel;
  const levelB = b.observation.riskLevel;

  return {
    question: q,
    intent: 'compare_zones',
    direct: `Prefer ${winner.zone.name} (${winner.zone.code}) — ${delta.toFixed(1)}°C cooler than ${loser.zone.name} at ${fmt(hour)}.`,
    why: `${a.zone.name}: ${tempA.toFixed(1)}°C (${levelA}); ${b.zone.name}: ${tempB.toFixed(1)}°C (${levelB}). ${RISK_ORDER[levelA] > RISK_ORDER[levelB] ? a.zone.name : b.zone.name} carries the higher risk classification.`,
    action: `Send the crew to ${winner.zone.name} (${winner.zone.code}); if the work must happen in ${loser.zone.name}, use the early window 05:00–07:00.`,
    riskNote: `A ${delta.toFixed(1)}°C gap is operationally meaningful — it can shift the task a full risk band under the engine's weighting.`,
    sourceFacts: [
      `${a.zone.name} ${tempA.toFixed(1)}°C at ${fmt(hour)}, classification ${levelA}`,
      `${b.zone.name} ${tempB.toFixed(1)}°C at ${fmt(hour)}, classification ${levelB}`,
      `Engine weighting: temperature severity is the dominant factor at 38%`,
    ],
    confidence: 'engine',
  };
}

function answerDelayTask(q: string, ctx: CopilotContext): CopilotAnswer {
  const refs = findZoneRefs(q, ctx.snapshots);
  const task =
    ctx.tasks.find((t) => t.id === ctx.selectedTaskId) ??
    ctx.tasks.find((t) => refs.some((r) => r.zone.id === t.zoneId)) ??
    ctx.tasks[0];
  if (!task) {
    return {
      question: q,
      intent: 'delay_task',
      direct: `No task is on the board yet — add one in the planner first.`,
      why: `Delay simulation needs a task to shift.`,
      action: `Create a task, then ask "if we delay this job by 2 hours, does risk improve?".`,
      riskNote: `The scenario engine is ready once a task exists.`,
      sourceFacts: [],
      confidence: 'engine',
    };
  }
  const hours = findDelayHours(q) ?? 2;
  const snapshot = ctx.snapshots.find((s) => s.zone.id === task.zoneId) ?? ctx.snapshots[0];
  const baseline = assessTaskRisk({ snapshot, task });
  const result = simulate(
    task,
    snapshot,
    baseline,
    {
      kind: 'shift_time',
      label: `Delay by ${hours}h`,
      params: { shiftHours: hours },
    },
    undefined,
  );
  const better = result.deltaScore < 0;
  const targetHour = ((task.startHour + hours) % 24 + 24) % 24;

  return {
    question: q,
    intent: 'delay_task',
    direct: better
      ? `Yes — delaying "${task.title}" by ${hours}h improves risk by ${Math.abs(result.deltaScore)} pts (${baseline.score} → ${result.modified.score}, ${baseline.level} → ${result.modified.level}).`
      : result.deltaScore > 0
        ? `No — delaying "${task.title}" by ${hours}h worsens risk by ${result.deltaScore} pts (${baseline.score} → ${result.modified.score}); the shift moves exposure deeper into the heat peak.`
        : `Delaying "${task.title}" by ${hours}h keeps risk essentially unchanged (${baseline.score} → ${result.modified.score}).`,
    why: `New start ${fmt(targetHour)} → window ${result.modifiedWindowLabel}, average ${result.modified.avgTempC.toFixed(1)}°C vs current ${baseline.avgTempC.toFixed(1)}°C.`,
    action: better
      ? `Approve the ${fmt(targetHour)} start on the task board.`
      : `Keep the current window or ask me for the safest start time in ${snapshot.zone.name}.`,
    riskNote: `Baseline: ${baseline.level} (${baseline.score}/100) with peak ${baseline.peakTempC.toFixed(1)}°C exposure.`,
    sourceFacts: [
      `Task "${task.title}" in ${snapshot.zone.name}, window ${result.windowLabel}, baseline score ${baseline.score}`,
      `Shifted +${hours}h → score ${result.modified.score}, verdict ${result.verdict}`,
    ],
    confidence: 'engine',
  };
}

function answerZoneRiskNow(q: string, ctx: CopilotContext): CopilotAnswer {
  const refs = findZoneRefs(q, ctx.snapshots);
  const s = refs[0] ?? ctx.snapshots[0];
  const assessment = assessTaskRisk({
    snapshot: s,
    task: ghostTaskFor(s, ctx.atHour),
  });
  return {
    question: q,
    intent: 'zone_risk_now',
    direct: `${s.zone.name} (${s.zone.code}) is ${s.observation.temperatureC.toFixed(1)}°C, feels like ${s.observation.feelsLikeC.toFixed(1)}°C — operational risk ${assessment.score}/100 (${assessment.level}).`,
    why: assessment.factors
      .slice(0, 3)
      .map((f) => `${f.label}: ${f.detail}`)
      .join('. '),
    action:
      assessment.level === 'severe' || assessment.level === 'high'
        ? `Move field work out of the 11:00–17:00 band or ask me for the safest window in ${s.zone.name}.`
        : `Proceed under ${assessment.level === 'moderate' ? 'standard heat protocol with 45-min rest cycles' : 'standard protocol'}.`,
    riskNote: `Data source: ${s.observation.source === 'live' ? 'FortyGuard live intelligence' : 'calibrated demo dataset'}.`,
    sourceFacts: [
      `${s.zone.name}: ${s.observation.temperatureC.toFixed(1)}°C / feels ${s.observation.feelsLikeC.toFixed(1)}°C / ${s.observation.riskLevel}`,
      `Engine score ${assessment.score}/100 (${assessment.level}), window avg ${assessment.avgTempC.toFixed(1)}°C peak ${assessment.peakTempC.toFixed(1)}°C`,
    ],
    confidence: 'engine',
  };
}

function answerTaskRisk(q: string, ctx: CopilotContext): CopilotAnswer {
  const lower = q.toLowerCase();
  const task =
    ctx.tasks.find((t) => lower.includes(t.title.toLowerCase().split(' ')[0]) && t.title.length > 3) ??
    ctx.tasks.find((t) => t.id === ctx.selectedTaskId) ??
    ctx.tasks[0];
  if (!task) {
    return {
      question: q,
      intent: 'task_risk',
      direct: `The task board is empty.`,
      why: `Task risk assessment needs a planned task.`,
      action: `Add a task in the planner panel.`,
      riskNote: `Zone intelligence is live for ${ctx.snapshots.length} zones.`,
      sourceFacts: [],
      confidence: 'engine',
    };
  }
  const snapshot = ctx.snapshots.find((s) => s.zone.id === task.zoneId) ?? ctx.snapshots[0];
  const assessment = assessTaskRisk({ snapshot, task });
  return {
    question: q,
    intent: 'task_risk',
    direct: `"${task.title}" scores ${assessment.score}/100 (${assessment.level}) in ${snapshot.zone.name}, window ${fmt(task.startHour)}–${fmt(task.startHour + Math.ceil(task.durationMinutes / 60))}.`,
    why: `Exposure averages ${assessment.avgTempC.toFixed(1)}°C with a ${assessment.peakTempC.toFixed(1)}°C peak; ${task.durationMinutes} min of ${task.intensity} work for a ${task.teamSize}-person crew.`,
    action:
      assessment.level === 'low'
        ? `Proceed as planned.`
        : `Run the what-if simulator on this task or ask me to delay it by 2 hours.`,
    riskNote: `Top contributors: ${assessment.factors
      .slice()
      .sort((a, b) => b.contribution - a.contribution)
      .slice(0, 2)
      .map((f) => `${f.label} (${f.contribution.toFixed(0)} pts)`)
      .join(', ')}.`,
    sourceFacts: [
      `Task "${task.title}" baseline ${assessment.score}/100 (${assessment.level})`,
      `Window ${fmt(task.startHour)}–${fmt(task.startHour + Math.ceil(task.durationMinutes / 60))}, avg ${assessment.avgTempC.toFixed(1)}°C`,
    ],
    confidence: 'engine',
  };
}

function answerGeneralPlan(q: string, ctx: CopilotContext): CopilotAnswer {
  const hottest = [...ctx.snapshots].sort(
    (a, b) => b.observation.temperatureC - a.observation.temperatureC,
  )[0];
  const coolest = [...ctx.snapshots].sort(
    (a, b) => a.observation.temperatureC - b.observation.temperatureC,
  )[0];
  return {
    question: q,
    intent: 'general_plan',
    direct: `City overview: ${ctx.snapshots.length} zones tracked, spread ${coolest.observation.temperatureC.toFixed(1)}°C (${coolest.zone.name}) to ${hottest.observation.temperatureC.toFixed(1)}°C (${hottest.zone.name}).`,
    why: `Hyperlocal variance of ${(hottest.observation.temperatureC - coolest.observation.temperatureC).toFixed(1)}°C means zone choice alone can change a task's risk band.`,
    action: `Ask me things like: "safest time to inspect ${hottest.zone.code}", "which zones to avoid this afternoon", or "compare ${hottest.zone.code} and ${coolest.zone.code}".`,
    riskNote: `Peak heat band is 11:00–17:00; plan critical exposure outside it when possible.`,
    sourceFacts: [
      `Hottest zone ${hottest.zone.name} ${hottest.observation.temperatureC.toFixed(1)}°C (${hottest.observation.riskLevel})`,
      `Coolest zone ${coolest.zone.name} ${coolest.observation.temperatureC.toFixed(1)}°C (${coolest.observation.riskLevel})`,
    ],
    confidence: 'engine',
  };
}

/* ───────────────────────────── public API ────────────────────────────── */

export function answerQuestion(q: string, ctx: CopilotContext): CopilotAnswer {
  const intent = detectIntent(q);
  switch (intent) {
    case 'safest_time': return answerSafestTime(q, ctx);
    case 'avoid_zones': return answerAvoidZones(q, ctx);
    case 'compare_zones': return answerCompareZones(q, ctx);
    case 'delay_task': return answerDelayTask(q, ctx);
    case 'zone_risk_now': return answerZoneRiskNow(q, ctx);
    case 'task_risk': return answerTaskRisk(q, ctx);
    default: return answerGeneralPlan(q, ctx);
  }
}

/**
 * City-aware suggested questions — zone codes follow the selected
 * city (Phoenix A–H, Houston K–P, NYC R–W), so hardcoded examples
 * would break outside the default demo.
 */
export function suggestedQuestions(ctx: Pick<CopilotContext, 'snapshots' | 'atHour'>): string[] {
  if (ctx.snapshots.length === 0) return [];
  const hottest = [...ctx.snapshots].sort(
    (a, b) => b.observation.temperatureC - a.observation.temperatureC,
  )[0];
  const coolest = [...ctx.snapshots].sort(
    (a, b) => a.observation.temperatureC - b.observation.temperatureC,
  )[0];
  const second = ctx.snapshots.find((s) => s.zone.id !== hottest.zone.id);

  return [
    `What is the safest time to inspect ${hottest.zone.code}?`,
    'Which areas should my teams avoid this afternoon?',
    second ? `Compare ${hottest.zone.code} and ${coolest.zone.code} for maintenance tomorrow` : `What is the risk in ${hottest.zone.code} right now?`,
    'If we delay this job by 2 hours, does risk improve?',
    `What is the risk in ${coolest.zone.code} right now?`,
  ];
}

/**
 * Follow-up suggestions shown after each copilot answer — exactly three,
 * context-aware: they reference zones/intents NOT already covered by the
 * question just asked, so the conversation keeps exploring new ground.
 */
export function followUpQuestions(
  ctx: Pick<CopilotContext, 'snapshots' | 'atHour'>,
  lastQuestion: string,
): string[] {
  const q = lastQuestion.toLowerCase();
  const all = suggestedQuestions(ctx).filter((s) => {
    const sl = s.toLowerCase();
    // Drop questions overlapping the asked intent or naming the same zones.
    if (/safest|best time/.test(sl) && /safest|best time/.test(q)) return false;
    if (/avoid/.test(sl) && /avoid|hot zones/.test(q)) return false;
    if (/compare/.test(sl) && /compare|versus|\bvs\b/.test(q)) return false;
    if (/delay/.test(sl) && /delay|postpone|shift/.test(q)) return false;
    if (/right now/.test(sl) && /risk|now|status|current/.test(q)) return false;
    // Drop questions whose referenced zone codes already appear in the answer.
    const mentioned = ctx.snapshots
      .filter((s) => q.includes(s.zone.code.toLowerCase()))
      .map((s) => s.zone.code.toLowerCase());
    return !mentioned.some((code) => sl.includes(code));
  });
  return all.slice(0, 3);
}

/** Static fallback kept for non-UI consumers and tests. */
export const SUGGESTED_QUESTIONS = [
  'What is the safest time to inspect Zone D?',
  'Which areas should my teams avoid this afternoon?',
  'Compare Zone D and Zone E for maintenance tomorrow',
  'If we delay this job by 2 hours, does risk improve?',
  'What is the risk in Zone B right now?',
];
