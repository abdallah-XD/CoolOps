/**
 * CoolOps AI — LLM provider (optional language layer)
 * ------------------------------------------------------------------
 * OpenAI-compatible chat completion over the /llm dev proxy. Used
 * only to reword deterministic answers. Any failure falls back to
 * the engine text silently — the copilot never depends on it.
 */

import { buildRewritePrompt, COPILOT_SYSTEM_PROMPT } from './prompts';

interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

function config(): LlmConfig | null {
  // Master switch first — the layer is opt-in even when a key is present.
  const enabled = (import.meta.env.VITE_LLM_ENABLED as string | undefined) ?? 'false';
  if (enabled !== 'true' && enabled !== '1') return null;
  const apiKey = (import.meta.env.VITE_LLM_API_KEY as string | undefined) ?? '';
  if (!apiKey) return null;
  return {
    baseUrl: (import.meta.env.VITE_LLM_BASE_URL as string | undefined) || 'https://api.openai.com',
    apiKey,
    model: (import.meta.env.VITE_LLM_MODEL as string | undefined) || 'gpt-4o-mini',
  };
}

export function llmAvailable(): boolean {
  return config() !== null;
}

export interface RewordedAnswer {
  direct: string;
  why: string;
  action: string;
  riskNote: string;
}

function parseLabeled(text: string): Partial<RewordedAnswer> | null {
  const grab = (label: string) => {
    const m = text.match(new RegExp(`${label}:\\s*(.+)`, 'i'));
    return m ? m[1].trim() : undefined;
  };
  const direct = grab('DIRECT');
  const why = grab('WHY');
  const action = grab('ACTION');
  const riskNote = grab('RISK');
  if (!direct || !action) return null;
  return { direct, why: why ?? '', action, riskNote: riskNote ?? '' };
}

/** Reword a structured copilot answer. Returns null on any failure. */
export async function rewordAnswer(structured: {
  question: string;
  direct: string;
  why: string;
  action: string;
  riskNote: string;
  sourceFacts: string[];
}): Promise<RewordedAnswer | null> {
  const cfg = config();
  if (!cfg) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const url = `${cfg.baseUrl.replace(/\/$/, '')}/v1/chat/completions`;
    const res = await fetch(import.meta.env.DEV ? '/llm/v1/chat/completions' : url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      signal: controller.signal,
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        max_tokens: 220,
        messages: [
          { role: 'system', content: COPILOT_SYSTEM_PROMPT },
          { role: 'user', content: buildRewritePrompt(structured) },
        ],
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const text: string | undefined = json?.choices?.[0]?.message?.content;
    if (!text) return null;
    const parsed = parseLabeled(text);
    if (!parsed || !parsed.direct || !parsed.action) return null;
    return parsed as RewordedAnswer;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
